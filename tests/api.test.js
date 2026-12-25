import assert from 'node:assert/strict'
import test from 'node:test'
import apiHandler from '../api/index.js'

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value
    },
    writeHead(statusCode, headers = {}) {
      this.statusCode = statusCode
      Object.assign(this.headers, headers)
    },
    end(body = '') {
      this.body = body
    },
  }
}

test('Vercel API route serves the health endpoint', async () => {
  const response = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/health', headers: {} },
    response,
  )

  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(JSON.parse(response.body), {
    status: 'ok',
    service: 'daystar-connect-api',
  })
})

test('realtime configuration exposes only the public Supabase key', async () => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_ANON_KEY = 'public-anon-key'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'private-service-role-key'

  try {
    const response = createResponse()
    await apiHandler(
      { method: 'GET', url: '/api/v1/realtime/config', headers: {} },
      response,
    )

    assert.equal(response.statusCode, 200)
    assert.match(response.headers['cache-control'], /s-maxage=3600/)
    assert.deepEqual(JSON.parse(response.body), {
      data: { url: 'https://example.supabase.co', anonKey: 'public-anon-key' },
    })
    assert.doesNotMatch(response.body, /private-service-role-key/)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('Offering accounts explain missing service-role table grants', async () => {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: '42501',
    message: 'permission denied for table offering_accounts',
  }), {
    status: 403,
    headers: { 'content-type': 'application/json' },
  })

  try {
    const response = createResponse()
    await apiHandler(
      { method: 'GET', url: '/api/v1/offering/accounts', headers: {} },
      response,
    )

    assert.equal(response.statusCode, 503)
    assert.match(JSON.parse(response.body).error, /permissions are incomplete/)
    assert.doesNotMatch(response.body, /permission denied for table/)
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('Vercel Bible route serves the public translations catalog', async () => {
  const response = createResponse()
  await apiHandler(
    {
      method: 'GET',
      url: '/api/index?__path=%2Fapi%2Fv1%2Fbible%2Ftranslations',
      headers: {},
    },
    response,
  )

  assert.equal(response.statusCode, 200)
  assert.ok(JSON.parse(response.body).data.some((translation) => translation.id === 'kjv'))
})

test('Vercel API rewrite preserves original query parameters', async () => {
  const response = createResponse()
  await apiHandler(
    {
      method: 'GET',
      url: '/api/index?__path=%2Fapi%2Fv1%2Fbible%2Ftranslations&source=guest',
      headers: {},
    },
    response,
  )

  assert.equal(response.statusCode, 200)
  assert.ok(JSON.parse(response.body).data.some((translation) => translation.id === 'kjv'))
})

test('Vercel auth route returns an API validation response for login', async () => {
  const response = createResponse()
  const request = {
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: {},
    async *[Symbol.asyncIterator]() {},
  }

  await apiHandler(request, response)

  assert.equal(response.statusCode, 400)
  assert.deepEqual(JSON.parse(response.body), {
    error: 'Request body must be valid JSON.',
  })
})

test('password setup route is public and rejects malformed one-time links', async () => {
  const response = createResponse()
  const request = {
    method: 'POST',
    url: '/api/v1/auth/password-setup',
    headers: {},
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ token: 'bad-token', newPassword: 'a sufficiently long password' }))
    },
  }

  await apiHandler(request, response)

  assert.equal(response.statusCode, 400)
  assert.match(JSON.parse(response.body).error, /invalid, expired, or has already been used/)
})

test('Vercel profile and department routes require an authenticated member', async () => {
  const originalVercelValue = process.env.VERCEL
  process.env.VERCEL = '1'
  try {
    for (const { method, url } of [
      { method: 'GET', url: '/api/v1/profile/gallery' },
      { method: 'GET', url: '/api/v1/auth/lock-pin' },
      { method: 'POST', url: '/api/v1/auth/lock-pin' },
      { method: 'POST', url: '/api/v1/auth/lock-pin/verify' },
      { method: 'POST', url: '/api/v1/auth/update-password' },
      { method: 'GET', url: '/api/v1/profile/id-card' },
      { method: 'POST', url: '/api/v1/profile/photo-upload-url' },
      { method: 'POST', url: '/api/v1/profile/birthday-photo-upload-url' },
      { method: 'PATCH', url: '/api/v1/profile/birthday-photo' },
      { method: 'GET', url: '/api/v1/birthdays/today' },
      { method: 'GET', url: '/api/v1/birthdays/comments/recent' },
      { method: 'GET', url: '/api/v1/birthdays/98b0e2b2-ec59-45f2-a728-94883a058013/community' },
      { method: 'GET', url: '/api/v1/community/rooms' },
      { method: 'GET', url: '/api/v1/community/rooms/98b0e2b2-ec59-45f2-a728-94883a058013/messages' },
      { method: 'POST', url: '/api/v1/community/rooms/98b0e2b2-ec59-45f2-a728-94883a058013/messages' },
      { method: 'POST', url: '/api/v1/admin/community/rooms/98b0e2b2-ec59-45f2-a728-94883a058013/members/98b0e2b2-ec59-45f2-a728-94883a058014' },
      { method: 'POST', url: '/api/v1/birthdays/98b0e2b2-ec59-45f2-a728-94883a058013/comments' },
      { method: 'PUT', url: '/api/v1/birthdays/98b0e2b2-ec59-45f2-a728-94883a058013/reactions' },
      { method: 'DELETE', url: '/api/v1/birthdays/98b0e2b2-ec59-45f2-a728-94883a058013/comments/c0d8c1d9-4d31-4c61-a0cc-48d3b3d19f90/reactions' },
      { method: 'GET', url: '/api/v1/departments/managed' },
    ]) {
      const response = createResponse()
      await apiHandler(
        { method, url, headers: {}, async *[Symbol.asyncIterator]() {} },
        response,
      )

      assert.equal(response.statusCode, 401, `${method} ${url} should require a member`)
      assert.deepEqual(JSON.parse(response.body), {
        error: 'Sign in is required.',
      })
    }

    const uploadUrlResponse = createResponse()
    await apiHandler(
      {
        method: 'POST',
        url: '/api/v1/profile/gallery/upload-url',
        headers: {},
        async *[Symbol.asyncIterator]() {},
      },
      uploadUrlResponse,
    )
    assert.equal(uploadUrlResponse.statusCode, 401)
  } finally {
    if (originalVercelValue === undefined) delete process.env.VERCEL
    else process.env.VERCEL = originalVercelValue
  }
})

test('Vercel admin routes reach the API authentication guard', async () => {
  const dashboardResponse = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/admin/dashboard', headers: {} },
    dashboardResponse,
  )

  assert.equal(dashboardResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(dashboardResponse.body), {
    error: 'Sign in is required.',
  })

  const statusResponse = createResponse()
  await apiHandler(
    {
      method: 'PATCH',
      url: '/api/v1/admin/business-submissions/123e4567-e89b-12d3-a456-426614174000/status',
      headers: {},
    },
    statusResponse,
  )

  assert.equal(statusResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(statusResponse.body), {
    error: 'Sign in is required.',
  })

  const memberApplicationReviewResponse = createResponse()
  await apiHandler(
    {
      method: 'PATCH',
      url: '/api/v1/admin/member-applications/123e4567-e89b-12d3-a456-426614174000/review',
      headers: {},
    },
    memberApplicationReviewResponse,
  )

  assert.equal(memberApplicationReviewResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(memberApplicationReviewResponse.body), {
    error: 'Sign in is required.',
  })

  const memberUpdateResponse = createResponse()
  await apiHandler(
    {
      method: 'PATCH',
      url: '/api/v1/admin/members/123e4567-e89b-12d3-a456-426614174000',
      headers: {},
    },
    memberUpdateResponse,
  )

  assert.equal(memberUpdateResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(memberUpdateResponse.body), {
    error: 'Sign in is required.',
  })

  const originalVercelValue = process.env.VERCEL
  process.env.VERCEL = '1'
  const savedPhotosResponse = createResponse()
  try {
    await apiHandler(
      {
        method: 'GET',
        url: '/api/v1/service-photos/saved',
        headers: {},
      },
      savedPhotosResponse,
    )
  } finally {
    if (originalVercelValue === undefined) delete process.env.VERCEL
    else process.env.VERCEL = originalVercelValue
  }

  assert.equal(savedPhotosResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(savedPhotosResponse.body), {
    error: 'Sign in is required.',
  })

  const membersResponse = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/admin/members', headers: {} },
    membersResponse,
  )

  assert.equal(membersResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(membersResponse.body), {
    error: 'Sign in is required.',
  })

  const landingEditorResponse = createResponse()
  await apiHandler(
    {
      method: 'PUT',
      url: '/api/v1/admin/landing-content',
      headers: {},
      async *[Symbol.asyncIterator]() {},
    },
    landingEditorResponse,
  )
  assert.equal(landingEditorResponse.statusCode, 401)

  const visitPlansResponse = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/admin/visitor-plans', headers: {} },
    visitPlansResponse,
  )
  assert.equal(visitPlansResponse.statusCode, 401)

  const visitorReplyResponse = createResponse()
  await apiHandler(
    {
      method: 'POST',
      url: '/api/v1/admin/visitor-plans/123e4567-e89b-12d3-a456-426614174000/reply',
      headers: {},
    },
    visitorReplyResponse,
  )
  assert.equal(visitorReplyResponse.statusCode, 401)

  for (const route of [
    '/departments',
    '/ads',
    '/content',
    '/live-stream',
    '/member-applications',
    '/landing-media-upload-url',
  ]) {
    const response = createResponse()
    await apiHandler(
      {
        method: route === '/landing-media-upload-url' ? 'POST' : 'GET',
        url: `/api/v1/admin${route}`,
        headers: {},
        async *[Symbol.asyncIterator]() {},
      },
      response,
    )
    assert.equal(response.statusCode, 401, `${route} should require an administrator`)
  }

  const stopStreamResponse = createResponse()
  await apiHandler(
    { method: 'POST', url: '/api/v1/live-stream/stop', headers: {} },
    stopStreamResponse,
  )
  assert.equal(stopStreamResponse.statusCode, 401)

  const uploadResponse = createResponse()
  await apiHandler(
    {
      method: 'POST',
      url: '/api/v1/admin/sermon-upload',
      headers: {},
      async *[Symbol.asyncIterator]() {},
    },
    uploadResponse,
  )
  assert.equal(uploadResponse.statusCode, 401)

  const accountResponse = createResponse()
  await apiHandler(
    {
      method: 'POST',
      url: '/api/v1/admin/members',
      headers: {},
      async *[Symbol.asyncIterator]() {},
    },
    accountResponse,
  )
  assert.equal(accountResponse.statusCode, 401)

  const memberImportResponse = createResponse()
  await apiHandler(
    {
      method: 'POST',
      url: '/api/v1/admin/members/import',
      headers: {},
      async *[Symbol.asyncIterator]() {},
    },
    memberImportResponse,
  )
  assert.equal(memberImportResponse.statusCode, 401)
})

test('SMS and Evangelism routes require member, worker, admin, or cron authorization', async () => {
  const originalVercelValue = process.env.VERCEL
  process.env.VERCEL = '1'
  try {
    for (const { method, url, expectedError } of [
      { method: 'GET', url: '/api/v1/profile/sms-preference', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/worker/evangelism-report', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/admin/birthday-sms/settings', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/admin/bulk-sms', expectedError: 'Sign in is required.' },
      { method: 'POST', url: '/api/v1/admin/bulk-sms', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/admin/seasonal-email', expectedError: 'Sign in is required.' },
      { method: 'POST', url: '/api/v1/admin/seasonal-email', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/admin/evangelism-reports', expectedError: 'Sign in is required.' },
      { method: 'GET', url: '/api/v1/cron/birthday-email', expectedError: 'A valid cron authorization is required.' },
      { method: 'GET', url: '/api/v1/cron/birthday-sms', expectedError: 'A valid cron authorization is required.' },
      { method: 'GET', url: '/api/v1/cron/seasonal-email', expectedError: 'A valid cron authorization is required.' },
    ]) {
      const response = createResponse()
      await apiHandler({ method, url, headers: {} }, response)
      assert.equal(response.statusCode, 401, `${method} ${url} should reject unauthenticated requests`)
      assert.equal(JSON.parse(response.body).error, expectedError)
    }
  } finally {
    if (originalVercelValue === undefined) delete process.env.VERCEL
    else process.env.VERCEL = originalVercelValue
  }
})

test('public membership submissions validate without creating an account', async () => {
  const response = createResponse()
  const request = {
    method: 'POST',
    url: '/api/v1/member-applications',
    headers: {},
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ displayName: 'Ada' }))
    },
  }
  await apiHandler(request, response)
  assert.equal(response.statusCode, 400)
  assert.match(JSON.parse(response.body).error, /email address or an international phone number/)
})

test('public parish content route validates its content type', async () => {
  const response = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/content?type=unknown', headers: {} },
    response,
  )

  assert.equal(response.statusCode, 400)
  assert.match(JSON.parse(response.body).error, /supported parish content type/)
})

test('public landing content route reaches storage configuration', async () => {
  const response = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/landing-content', headers: {} },
    response,
  )
  assert.equal(response.statusCode, 503)
  assert.match(JSON.parse(response.body).error, /Supabase authentication and data storage/)
})

test('public visit planner rejects invalid requests before database access', async () => {
  const response = createResponse()
  await apiHandler(
    {
      method: 'POST',
      url: '/api/v1/visitor-plans',
      headers: {},
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(JSON.stringify({
          displayName: 'Ada Visitor',
          email: 'ada@example.com',
          phone: '+2348012345678',
          preferredVisitDate: '2024-13-40',
        }))
      },
    },
    response,
  )
  assert.equal(response.statusCode, 400)
  assert.match(JSON.parse(response.body).error, /valid visit date/)
})

test('Vercel API route allows authenticated frontend preflight requests', async () => {
  const response = createResponse()
  await apiHandler(
    {
      method: 'OPTIONS',
      url: '/api/v1/admin/business-submissions/ad-1/status',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-headers': 'authorization,content-type',
      },
    },
    response,
  )

  assert.equal(response.statusCode, 204)
  assert.match(response.headers['access-control-allow-methods'], /PATCH/)
  assert.match(response.headers['access-control-allow-methods'], /DELETE/)
  assert.match(response.headers['access-control-allow-headers'], /Authorization/)
})

test('Vercel API allows the deployed frontend origins', async () => {
  for (const origin of [
    'https://daystar-hazel.vercel.app',
    'https://rccgdaystar.com.ng',
    'https://www.rccgdaystar.com.ng',
  ]) {
    const response = createResponse()
    await apiHandler(
      {
        method: 'OPTIONS',
        url: '/api/v1/auth/login',
        headers: {
          origin,
          'access-control-request-headers': 'content-type',
        },
      },
      response,
    )

    assert.equal(response.statusCode, 204, origin)
    assert.equal(response.headers['access-control-allow-origin'], origin)
  }
})

test('Vercel API allows the frontend dev server on port 5174', async () => {
  const response = createResponse()
  await apiHandler(
    {
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: {
        origin: 'http://localhost:5174',
        'access-control-request-headers': 'content-type',
      },
    },
    response,
  )

  assert.equal(response.statusCode, 204)
  assert.equal(response.headers['access-control-allow-origin'], 'http://localhost:5174')
})
