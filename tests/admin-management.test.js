import assert from 'node:assert/strict'
import test from 'node:test'
import {
  validateContentPost,
  validateContentStatus,
  validateDepartmentPosition,
  validateLiveStream,
  validateMemberAccount,
  validateMemberImport,
  validateMemberApplication,
  validateSermonUpload,
  validateMemberUpdate,
  validateParishAd,
} from '../src/validators/admin.js'
import {
  assignDepartmentMember,
  createAdminContent,
  deleteAdminContent,
  setAdminMemberPassword,
  setAdminMemberPin,
  updateAdminMember,
  updateAdminLiveStream,
  updateAdminContent,
} from '../src/services/admin-management.js'

test('member updates permit member, worker, and pastoral team roles', () => {
  const changes = validateMemberUpdate({
    displayName: '  Alex Daystar ',
    role: 'worker',
    status: 'active',
  })

  assert.equal(changes.display_name, 'Alex Daystar')
  assert.equal(changes.role, 'worker')
  assert.equal(changes.status, 'active')
  assert.doesNotThrow(() => new Date(changes.updated_at).toISOString())
  assert.equal(validateMemberUpdate({
    displayName: 'Alex',
    role: 'pastoral_team',
    status: 'active',
  }).role, 'pastoral_team')
  assert.throws(
    () => validateMemberUpdate({ displayName: 'Alex', role: 'admin', status: 'active' }),
    /supported account role/,
  )
})

test('promoting a member resets their password and returns the generated worker ID', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  delete process.env.RESEND_API_KEY
  delete process.env.RESEND_FROM_EMAIL
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    requests.push({ url, options })
    if (url.includes('/rest/v1/user_profiles') && options?.method === 'PATCH') {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        display_name: 'Ada Worker',
        email: 'ada@example.com',
        phone: '+2348012345678',
        worker_id: 'DSW-000042',
        role: 'worker',
        status: 'active',
        must_change_password: true,
      }])
    }
    if (url.includes('/rest/v1/user_profiles')) {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        role: 'member',
        status: 'active',
        must_change_password: false,
        worker_id: null,
      }])
    }
    if (url.includes('/auth/v1/admin/users/')) return Response.json({ id: '123e4567-e89b-12d3-a456-426614174000' })
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await updateAdminMember(
      '123e4567-e89b-12d3-a456-426614174000',
      { displayName: 'Ada Worker', role: 'worker', status: 'active' },
      '123e4567-e89b-12d3-a456-426614174001',
    )
    assert.equal(result.member.workerId, 'DSW-000042')
    assert.equal(result.member.mustChangePassword, true)
    assert.equal(result.temporaryPassword.length, 12)
    assert.deepEqual(result.emailNotification, { sent: false, reason: 'email_not_configured' })
    assert.equal(requests[2].options.method, 'PUT')
    assert.equal(JSON.parse(requests[2].options.body).password, result.temporaryPassword)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('admin password updates force the member to choose a new password at next sign-in', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(String(input))
    requests.push({ url, options })
    if (url.pathname.endsWith('/user_profiles') && options?.method === 'PATCH') {
      return Response.json([{ id: '123e4567-e89b-12d3-a456-426614174000' }])
    }
    if (url.pathname.endsWith('/user_profiles')) {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        role: 'member',
        must_change_password: false,
      }])
    }
    if (url.pathname.endsWith('/auth/v1/admin/users/123e4567-e89b-12d3-a456-426614174000')) {
      return Response.json({ id: '123e4567-e89b-12d3-a456-426614174000' })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await setAdminMemberPassword(
      '123e4567-e89b-12d3-a456-426614174000',
      { password: 'Strong!Pass1' },
      '123e4567-e89b-12d3-a456-426614174001',
    )
    assert.deepEqual(result, { updated: true, mustChangePassword: true })
    assert.equal(JSON.parse(requests[1].options.body).must_change_password, true)
    assert.equal(JSON.parse(requests[2].options.body).password, 'Strong!Pass1')
    await assert.rejects(
      setAdminMemberPassword(
        '123e4567-e89b-12d3-a456-426614174000',
        { password: 'weak' },
        '123e4567-e89b-12d3-a456-426614174001',
      ),
      /Choose a new password/,
    )
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('admin PIN updates store a salted hash rather than the PIN itself', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(String(input))
    requests.push({ url, options })
    if (url.pathname.endsWith('/user_profiles') && options?.method !== 'PATCH') {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        role: 'member',
        must_change_password: false,
      }])
    }
    if (url.pathname.endsWith('/user_lock_pins')) return new Response(null, { status: 204 })
    if (url.pathname.endsWith('/user_profiles') && options?.method === 'PATCH') {
      return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await setAdminMemberPin(
      '123e4567-e89b-12d3-a456-426614174000',
      { pin: '0123' },
      '123e4567-e89b-12d3-a456-426614174001',
    )
    const savedPin = JSON.parse(requests[1].options.body)
    assert.deepEqual(result, { hasPin: true, lockPinRequired: false })
    assert.equal(savedPin.profile_id, '123e4567-e89b-12d3-a456-426614174000')
    assert.equal(savedPin.pin_salt.length, 32)
    assert.notEqual(savedPin.pin_hash, '0123')
    assert.equal(JSON.parse(requests[2].options.body).lock_pin_required, false)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('department positions include generic and pastoral roles', () => {
  assert.equal(validateDepartmentPosition('head'), 'head')
  assert.equal(validateDepartmentPosition('assistant'), 'assistant')
  assert.equal(validateDepartmentPosition('executive'), 'executive')
  assert.equal(validateDepartmentPosition('senior_pastor'), 'senior_pastor')
  assert.equal(validateDepartmentPosition('assistant_pastor'), 'assistant_pastor')
  assert.equal(validateDepartmentPosition('deacon'), 'deacon')
  assert.equal(validateDepartmentPosition('deaconess'), 'deaconess')
  assert.equal(validateDepartmentPosition('secretary'), 'secretary')
  assert.equal(validateDepartmentPosition('financial_secretary'), 'financial_secretary')
  assert.equal(validateDepartmentPosition('treasurer'), 'treasurer')
  assert.throws(() => validateDepartmentPosition('admin'), /Choose a valid department position/)
})

test('admin department assignments use the atomic membership RPC', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(String(input))
    requests.push({ url, options })
    if (url.pathname.endsWith('/user_profiles')) {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        status: 'active',
        role: 'worker',
      }])
    }
    if (url.pathname.endsWith('/departments')) {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Media & Technical',
      }])
    }
    if (url.pathname.endsWith('/rpc/assign_department_member')) {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174003',
        department_id: '123e4567-e89b-12d3-a456-426614174001',
        profile_id: '123e4567-e89b-12d3-a456-426614174000',
        position: 'head',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const assignment = await assignDepartmentMember(
      '123e4567-e89b-12d3-a456-426614174001',
      '123e4567-e89b-12d3-a456-426614174000',
      { position: 'head' },
    )
    assert.equal(assignment.position, 'head')
    assert.equal(requests[2].options.method, 'POST')
    assert.deepEqual(JSON.parse(requests[2].options.body), {
      p_department_id: '123e4567-e89b-12d3-a456-426614174001',
      p_profile_id: '123e4567-e89b-12d3-a456-426614174000',
      p_position: 'head',
    })
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('admin ads reject unsafe protocols and preserve secure target URLs', () => {
  assert.equal(
    validateParishAd({
      title: 'Daystar shop',
      category: 'Business',
      description: 'A parish business advert.',
      targetUrl: 'https://example.com/shop',
    }).target_url,
    'https://example.com/shop',
  )
  assert.throws(
    () => validateParishAd({
      title: 'Unsafe ad',
      category: 'Business',
      description: 'An unsafe link.',
      targetUrl: 'javascript:alert(1)',
    }),
    /HTTP or HTTPS/,
  )
})

test('parish content and live stream inputs are validated', () => {
  assert.equal(
    validateContentPost({
      contentType: 'sunday_school',
      title: 'Faith lesson',
      body: 'A weekly lesson.',
      status: 'published',
    }).content_type,
    'sunday_school',
  )
  assert.equal(validateContentStatus('archived'), 'archived')
  assert.equal(
    validateLiveStream({
      title: 'Sunday worship',
      platform: 'youtube',
      streamUrl: 'https://youtu.be/AbCdEfGh123',
      isLive: true,
    }).stream_url,
    'https://youtu.be/AbCdEfGh123',
  )
  assert.throws(
    () => validateLiveStream({
      title: 'Sunday worship',
      platform: 'instagram',
      streamUrl: 'https://example.com/live',
      isLive: true,
    }),
    /Instagram profile or live stream/,
  )
})

test('starting a live stream reports zero deliveries when no devices are subscribed', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    WEB_PUSH_PUBLIC_KEY: process.env.WEB_PUSH_PUBLIC_KEY,
    WEB_PUSH_PRIVATE_KEY: process.env.WEB_PUSH_PRIVATE_KEY,
    WEB_PUSH_SUBJECT: process.env.WEB_PUSH_SUBJECT,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  process.env.WEB_PUSH_PUBLIC_KEY = 'test-public-key'
  process.env.WEB_PUSH_PRIVATE_KEY = 'test-private-key'
  process.env.WEB_PUSH_SUBJECT = 'mailto:push@daystar.org'

  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/live_stream_settings')) {
      if (url.searchParams.has('on_conflict')) {
        return Response.json([{
          id: 1,
          title: 'Sunday worship',
          platform: 'youtube',
          stream_url: 'https://youtu.be/AbCdEfGh123',
          is_live: true,
        }])
      }
      return Response.json([{
        id: 1,
        title: 'Sunday worship',
        platform: 'youtube',
        stream_url: 'https://youtu.be/AbCdEfGh123',
        is_live: false,
      }])
    }
    if (url.pathname.endsWith('/web_push_subscriptions')) return Response.json([])
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const saved = await updateAdminLiveStream({
      title: 'Sunday worship',
      platform: 'youtube',
      streamUrl: 'https://youtu.be/AbCdEfGh123',
      isLive: true,
    }, '123e4567-e89b-12d3-a456-426614174001')
    assert.equal(saved.isLive, true)
    assert.deepEqual(saved.notificationResult, { sent: 0 })
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('announcement images are validated and saved from the landing-media bucket', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

  const image = {
    contentType: 'announcement',
    title: 'Sunday service',
    body: 'Join us this Sunday.',
    status: 'published',
    mediaType: 'image',
    mediaSource: 'supabase',
    mediaPath: '123e4567-e89b-12d3-a456-426614174000.jpg',
    mediaMimeType: 'image/jpeg',
  }
  const validated = validateContentPost(image)
  assert.equal(validated.media_type, 'image')
  assert.equal(validated.media_path, image.mediaPath)
  assert.throws(
    () => validateContentPost({ ...image, mediaPath: '123e4567-e89b-12d3-a456-426614174000.png' }),
    /announcement image/,
  )
  assert.throws(
    () => validateContentPost({ ...image, contentType: 'devotional' }),
    /only be attached to announcements/,
  )

  t.mock.method(globalThis, 'fetch', async (input, options) => {
    assert.match(String(input), /\/rest\/v1\/parish_content$/)
    const body = JSON.parse(options.body)
    assert.equal(
      body.media_url,
      'https://daystar.example/storage/v1/object/public/landing-media/123e4567-e89b-12d3-a456-426614174000.jpg',
    )
    return Response.json([body])
  })

  try {
    const created = await createAdminContent(image, '123e4567-e89b-12d3-a456-426614174001')
    assert.equal(created.media_type, 'image')
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('admin announcement updates and deletes are persisted', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  let updateRequests = 0
  let deleteRequests = 0

  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = String(input)
    if (url.includes('/rest/v1/parish_content')) {
      if (options.method === 'PATCH') {
        updateRequests += 1
        const body = JSON.parse(options.body)
        assert.equal(body.title, 'Updated announcement')
        assert.equal(body.status, 'draft')
        return Response.json([{ id: '123e4567-e89b-12d3-a456-426614174000', ...body }])
      }
      if (options.method === 'DELETE') {
        deleteRequests += 1
        return new Response(null, { status: 204 })
      }
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        content_type: 'announcement',
        status: 'draft',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const updated = await updateAdminContent('123e4567-e89b-12d3-a456-426614174000', {
      contentType: 'announcement',
      title: 'Updated announcement',
      body: 'The announcement details changed.',
      scriptureReference: '',
      status: 'draft',
    })
    assert.equal(updated.title, 'Updated announcement')
    const deleted = await deleteAdminContent('123e4567-e89b-12d3-a456-426614174000')
    assert.deepEqual(deleted, { deleted: true })
    assert.equal(updateRequests, 1)
    assert.equal(deleteRequests, 1)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('membership forms require contact details and normalize submitted values', () => {
  assert.deepEqual(
    validateMemberApplication({
      displayName: '  Ada Daystar ',
      email: ' ADA@DAYSTAR.ORG ',
      phone: '+234 801-234-5678',
      message: '  Please contact me. ',
    }),
    {
      display_name: 'Ada Daystar',
      email: 'ada@daystar.org',
      phone: '+2348012345678',
      message: 'Please contact me.',
    },
  )
  assert.throws(
    () => validateMemberApplication({ displayName: 'Ada', email: '', phone: '' }),
    /email address or an international phone number/,
  )
  assert.equal(
    validateMemberApplication({ displayName: 'Ada', email: 'ada@daystar.org', phone: '0801-234-5678' }).phone,
    '08012345678',
  )
  assert.equal(
    validateMemberAccount({ displayName: 'Ada', email: 'ada@daystar.org', phone: '08012345678' }).phone,
    '+2348012345678',
  )
  assert.throws(
    () => validateMemberAccount({
      displayName: 'Ada',
      email: 'ada@daystar.org',
      role: 'admin',
    }),
    /supported account role/,
  )
})

test('member CSV imports normalize valid rows and preserve row-level validation errors', () => {
  assert.deepEqual(
    validateMemberImport({
      members: [
        {
          rowNumber: 4,
          displayName: ' Ada Daystar ',
          email: 'ADA@DAYSTAR.ORG',
          phone: '',
          role: 'member',
        },
        {
          rowNumber: 5,
          displayName: 'No contact',
          email: '',
          phone: '',
          role: 'member',
        },
      ],
    }),
    [
      {
        rowNumber: 4,
        account: {
          display_name: 'Ada Daystar',
          email: 'ada@daystar.org',
          phone: null,
          role: 'member',
        },
      },
      {
        rowNumber: 5,
        error: 'Enter an email address or an international phone number.',
      },
    ],
  )
  assert.throws(
    () => validateMemberImport({
      members: Array.from({ length: 51 }, (_, index) => ({
        displayName: `Member ${index}`,
        email: `member${index}@example.com`,
      })),
    }),
    /no more than 50 members/,
  )
})

test('sermon uploads enforce supported media types and the 50 MB cap', () => {
  assert.equal(
    validateSermonUpload({
      fileName: 'service.mp4',
      mimeType: 'video/mp4',
      mediaType: 'video',
      size: 50 * 1024 * 1024,
    }).extension,
    '.mp4',
  )
  assert.throws(
    () => validateSermonUpload({
      fileName: 'service.mp4',
      mimeType: 'video/mp4',
      mediaType: 'video',
      size: 50 * 1024 * 1024 + 1,
    }),
    /50 MB/,
  )
  assert.throws(
    () => validateSermonUpload({
      fileName: 'service.exe',
      mimeType: 'application/octet-stream',
      mediaType: 'video',
      size: 100,
    }),
    /supported audio or video/,
  )
})

test('sermon content validates Drive links and uploaded object paths', () => {
  const drivePost = validateContentPost({
    contentType: 'sermon',
    title: 'Sunday service',
    body: 'Message notes.',
    mediaSource: 'google_drive',
    mediaType: 'video',
    mediaUrl: 'https://drive.google.com/file/d/1AbCdEFghIJ/view?usp=sharing',
  })
  assert.equal(drivePost.media_url, 'https://drive.google.com/file/d/1AbCdEFghIJ/view')
  assert.throws(
    () => validateContentPost({
      contentType: 'sermon',
      title: 'Sunday service',
      body: 'Message notes.',
      mediaSource: 'google_drive',
      mediaType: 'video',
      mediaUrl: 'https://example.com/file/d/1AbCdEFghIJ/view',
    }),
    /Google Drive/,
  )
  assert.equal(
    validateContentPost({
      contentType: 'sermon',
      title: 'Sunday service',
      body: 'Message notes.',
      mediaSource: 'supabase',
      mediaType: 'audio',
      mediaMimeType: 'audio/mpeg',
      mediaPath: '123e4567-e89b-12d3-a456-426614174000.mp3',
    }).media_source,
    'supabase',
  )
})
