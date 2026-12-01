import test from 'node:test'
import assert from 'node:assert/strict'
import { validateLoginCredentials } from '../src/validators/auth.js'
import { requireAuthenticatedUser } from '../src/middleware/authentication.js'
import { signIn } from '../src/services/auth.js'
import { HttpError } from '../src/utils/http.js'

test('login accepts an email and preserves the password', () => {
  assert.deepEqual(
    validateLoginCredentials({ identifier: ' Ada@Daystar.org ', password: ' pass word ' }),
    { email: 'ada@daystar.org', password: ' pass word ' },
  )
})

test('login normalizes international phone formatting', () => {
  assert.deepEqual(
    validateLoginCredentials({ identifier: '+234 (801) 234-5678', password: 'secret' }),
    { phone: '+2348012345678', password: 'secret' },
  )
})

test('login rejects a phone number without an international country code', () => {
  assert.throws(
    () => validateLoginCredentials({ identifier: '08012345678', password: 'secret' }),
    (error) => error instanceof HttpError && error.statusCode === 400,
  )
})

test('login authenticates with Supabase and returns the assigned profile role', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY

  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    requests.push({ url, options })
    if (url.includes('/auth/v1/token')) {
      return Response.json({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 3600,
        user: { id: 'manager-id' },
      })
    }
    if (url.includes('/rest/v1/user_profiles')) {
      return Response.json([{
        id: 'manager-id',
        display_name: 'Ada Manager',
        phone: '+2348012345678',
        email: 'ada@daystar.org',
        role: 'admin',
        status: 'active',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const session = await signIn({ identifier: 'ada@daystar.org', password: 'secret' })
    const loginBody = JSON.parse(requests[0].options.body)

    assert.deepEqual(loginBody, { email: 'ada@daystar.org', password: 'secret' })
    assert.equal(session.user.role, 'admin')
    assert.equal(session.accessToken, 'access-token')
    assert.equal(session.refreshToken, 'refresh-token')
    assert.equal(requests[1].options.headers.apikey, 'test-anon-key')
    assert.equal(requests[1].options.headers.authorization, 'Bearer access-token')
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('authenticated routes reject missing bearer tokens', async () => {
  await assert.rejects(
    requireAuthenticatedUser({ headers: {} }),
    (error) => error instanceof HttpError && error.statusCode === 401,
  )
})
