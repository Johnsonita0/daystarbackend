import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import { completePasswordSetup, createPasswordSetupLink } from '../src/services/password-setup.js'
import { HttpError } from '../src/utils/http.js'
import { validatePasswordSetup } from '../src/validators/auth.js'

const userId = '123e4567-e89b-12d3-a456-426614174000'
const threeDaysMs = 3 * 24 * 60 * 60 * 1000

function saveEnvironment(keys) {
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]))
}

function restoreEnvironment(saved) {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

test('password setup links store only a token hash and expire after three days', async (t) => {
  const savedEnvironment = saveEnvironment(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PUBLIC_APP_URL'])
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  process.env.PUBLIC_APP_URL = 'https://www.rccgdaystar.com.ng'
  let request
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    request = { url: new URL(String(input)), options }
    return new Response(null, { status: 204 })
  })

  try {
    const before = Date.now()
    const setupUrl = await createPasswordSetupLink(userId)
    const after = Date.now()
    const token = new URL(setupUrl).hash.slice('#token='.length)
    const body = JSON.parse(request.options.body)
    const expiry = Date.parse(body.expires_at)

    assert.match(token, /^[A-Za-z0-9_-]{43}$/)
    assert.equal(setupUrl, `https://www.rccgdaystar.com.ng/setup-password#token=${token}`)
    assert.equal(request.url.pathname, '/rest/v1/password_setup_tokens')
    assert.equal(request.url.searchParams.get('on_conflict'), 'user_id')
    assert.equal(body.user_id, userId)
    assert.equal(body.token_hash, createHash('sha256').update(token).digest('hex'))
    assert.equal(body.token_hash.includes(token), false)
    assert.ok(expiry >= before + threeDaysMs)
    assert.ok(expiry <= after + threeDaysMs)
    assert.equal(request.options.headers.prefer, 'resolution=merge-duplicates,return=minimal')
  } finally {
    restoreEnvironment(savedEnvironment)
  }
})

test('password setup token can be redeemed only once and completes first-login setup', async (t) => {
  const savedEnvironment = saveEnvironment(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const requests = []
  let consumed = false
  let passwordUpdates = 0
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(String(input))
    requests.push({ url, options })

    if (url.pathname.endsWith('/password_setup_tokens') && options.method === 'PATCH') {
      if (consumed) return Response.json([])
      consumed = true
      return Response.json([{ user_id: userId }])
    }
    if (url.pathname.endsWith('/password_setup_tokens')) {
      return Response.json(consumed ? [] : [{ user_id: userId }])
    }
    if (url.pathname.endsWith('/user_profiles') && options.method === 'PATCH') {
      return Response.json([{ id: userId }])
    }
    if (url.pathname.endsWith('/user_profiles')) {
      return Response.json([{ id: userId, status: 'active', must_change_password: true }])
    }
    if (url.pathname.endsWith('/user_lock_pins')) return Response.json([])
    if (url.pathname.endsWith(`/auth/v1/admin/users/${userId}`) && options.method === 'PUT') {
      passwordUpdates += 1
      return Response.json({ id: userId })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await completePasswordSetup({ token, newPassword: 'a sufficiently long password' })
    assert.deepEqual(result, { completed: true })
    assert.equal(consumed, true)
    assert.equal(passwordUpdates, 1)

    const consumeRequest = requests.find(({ url, options }) => (
      url.pathname.endsWith('/password_setup_tokens') && options.method === 'PATCH'
    ))
    assert.equal(consumeRequest.url.searchParams.get('token_hash'), `eq.${tokenHash}`)
    assert.equal(consumeRequest.url.searchParams.get('consumed_at'), 'is.null')
    assert.ok(JSON.parse(consumeRequest.options.body).consumed_at)

    const passwordRequest = requests.find(({ url, options }) => (
      url.pathname.endsWith(`/auth/v1/admin/users/${userId}`) && options.method === 'PUT'
    ))
    assert.deepEqual(JSON.parse(passwordRequest.options.body), { password: 'a sufficiently long password' })

    const profileUpdate = requests.find(({ url, options }) => (
      url.pathname.endsWith('/user_profiles') && options.method === 'PATCH'
    ))
    assert.deepEqual(JSON.parse(profileUpdate.options.body), {
      must_change_password: false,
      lock_pin_required: true,
      updated_at: JSON.parse(profileUpdate.options.body).updated_at,
    })

    await assert.rejects(
      completePasswordSetup({ token, newPassword: 'another sufficiently long password' }),
      (error) => error instanceof HttpError && error.statusCode === 400,
    )
    assert.equal(passwordUpdates, 1)
  } finally {
    restoreEnvironment(savedEnvironment)
  }
})

test('password setup validates token format and password length', () => {
  const token = randomBytes(32).toString('base64url')
  assert.deepEqual(validatePasswordSetup({ token, newPassword: 'a sufficiently long password' }), {
    token,
    newPassword: 'a sufficiently long password',
  })
  assert.throws(() => validatePasswordSetup({ token: 'short', newPassword: 'a sufficiently long password' }), /link is invalid/)
  assert.throws(() => validatePasswordSetup({ token, newPassword: 'short' }), /at least 12 characters/)
})
