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

test('member updates permit only member or worker account roles', () => {
  const changes = validateMemberUpdate({
    displayName: '  Alex Daystar ',
    role: 'worker',
    status: 'active',
  })
  assert.equal(changes.display_name, 'Alex Daystar')
  assert.equal(changes.role, 'worker')
  assert.equal(changes.status, 'active')
  assert.doesNotThrow(() => new Date(changes.updated_at).toISOString())
  assert.throws(
    () => validateMemberUpdate({ displayName: 'Alex', role: 'admin', status: 'active' }),
    /Choose member or worker/,
  )
})

test('department positions are limited to head, executive, and member', () => {
  assert.equal(validateDepartmentPosition('head'), 'head')
  assert.equal(validateDepartmentPosition('executive'), 'executive')
  assert.throws(() => validateDepartmentPosition('admin'), /Choose Head, Executive, or Member/)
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
  assert.throws(
    () => validateMemberAccount({
      displayName: 'Ada',
      email: 'ada@daystar.org',
      role: 'admin',
    }),
    /Choose member or worker/,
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
