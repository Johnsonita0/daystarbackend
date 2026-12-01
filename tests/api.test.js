import assert from 'node:assert/strict'
import test from 'node:test'
import apiHandler from '../api/v1/[...route].js'
import bibleHandler from '../api/v1/bible/[...route].js'
import authHandler from '../api/v1/auth/[...route].js'
import adminHandler from '../api/v1/admin/[...route].js'
import profileHandler from '../api/v1/profile/[...route].js'
import profileGalleryUploadHandler from '../api/v1/profile/gallery/upload-url.js'
import memberApplicationReviewHandler from '../api/v1/admin/member-applications/[id]/review.js'
import adminMemberHandler from '../api/v1/admin/members/[id].js'
import adminStatusHandler from '../api/v1/admin/business-submissions/[id]/status.js'
import savedServicePhotosHandler from '../api/v1/service-photos/saved.js'
import adminVisitorPlansHandler from '../api/v1/admin/visitor-plans.js'
import adminVisitorPlanReplyHandler from '../api/v1/admin/visitor-plans/[id]/reply.js'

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
  assert.deepEqual(JSON.parse(response.body), {
    status: 'ok',
    service: 'daystar-connect-api',
  })
})

test('Vercel Bible route serves the public translations catalog', async () => {
  const response = createResponse()
  await bibleHandler(
    { method: 'GET', url: '/api/v1/bible/translations', headers: {} },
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

  await authHandler(request, response)

  assert.equal(response.statusCode, 400)
  assert.deepEqual(JSON.parse(response.body), {
    error: 'Request body must be valid JSON.',
  })
})

test('Vercel profile route serves nested photo APIs through the member auth guard', async () => {
  const originalVercelValue = process.env.VERCEL
  process.env.VERCEL = '1'
  try {
    for (const { method, url } of [
      { method: 'GET', url: '/api/v1/profile/gallery' },
      { method: 'GET', url: '/api/v1/profile/id-card' },
      { method: 'POST', url: '/api/v1/profile/photo-upload-url' },
    ]) {
      const response = createResponse()
      await profileHandler(
        { method, url, headers: {}, async *[Symbol.asyncIterator]() {} },
        response,
      )

      assert.equal(response.statusCode, 401, `${method} ${url} should require a member`)
      assert.deepEqual(JSON.parse(response.body), {
        error: 'Sign in is required.',
      })
    }

    const uploadUrlResponse = createResponse()
    await profileGalleryUploadHandler(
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
  await adminHandler(
    { method: 'GET', url: '/api/v1/admin/dashboard', headers: {} },
    dashboardResponse,
  )

  assert.equal(dashboardResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(dashboardResponse.body), {
    error: 'Sign in is required.',
  })

  const statusResponse = createResponse()
  await adminStatusHandler(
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
  await memberApplicationReviewHandler(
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
  await adminMemberHandler(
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
    await savedServicePhotosHandler(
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
  await adminHandler(
    { method: 'GET', url: '/api/v1/admin/members', headers: {} },
    membersResponse,
  )

  assert.equal(membersResponse.statusCode, 401)
  assert.deepEqual(JSON.parse(membersResponse.body), {
    error: 'Sign in is required.',
  })

  const landingEditorResponse = createResponse()
  await adminHandler(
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
  await adminVisitorPlansHandler(
    { method: 'GET', url: '/api/v1/admin/visitor-plans', headers: {} },
    visitPlansResponse,
  )
  assert.equal(visitPlansResponse.statusCode, 401)

  const visitorReplyResponse = createResponse()
  await adminVisitorPlanReplyHandler(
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
    await adminHandler(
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

  const uploadResponse = createResponse()
  await adminHandler(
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
  await adminHandler(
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
  await adminHandler(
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
  await authHandler(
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

test('Vercel API allows the deployed frontend origin', async () => {
  const response = createResponse()
  await authHandler(
    {
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: {
        origin: 'https://daystar-hazel.vercel.app',
        'access-control-request-headers': 'content-type',
      },
    },
    response,
  )

  assert.equal(response.statusCode, 204)
  assert.equal(
    response.headers['access-control-allow-origin'],
    'https://daystar-hazel.vercel.app',
  )
})

test('Vercel API allows the frontend dev server on port 5174', async () => {
  const response = createResponse()
  await authHandler(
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
