import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateLockPin,
  validateLoginCredentials,
  validateNewPassword,
  validatePasswordChange,
  validateSignInCodeRequest,
  validateSignInCodeVerification,
} from '../src/validators/auth.js'
import { requireAuthenticatedUser } from '../src/middleware/authentication.js'
import {
  changeOwnPassword,
  changeOwnPasswordWithCurrent,
  requestSignInCode,
  signIn,
  signOut,
  verifyOwnPassword,
  verifySignInCode,
} from '../src/services/auth.js'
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

test('worker IDs are accepted as login identifiers and normalized', () => {
  assert.deepEqual(
    validateLoginCredentials({ identifier: ' dsw-000042 ', password: 'secret' }),
    { workerId: 'DSW-000042', password: 'secret' },
  )
})

test('one-time sign-in codes require exactly six digits', () => {
  assert.deepEqual(
    validateSignInCodeRequest({ identifier: 'worker@daystar.org' }),
    { email: 'worker@daystar.org' },
  )
  assert.deepEqual(
    validateSignInCodeVerification({ identifier: 'DSW-000042', code: '123456' }),
    { workerId: 'DSW-000042', code: '123456' },
  )
  assert.throws(
    () => validateSignInCodeVerification({ identifier: 'worker@daystar.org', code: '12345' }),
    /six-digit sign-in code/,
  )
})

test('lock PINs require four digits and account password changes require the current password and password policy', () => {
  assert.equal(validateLockPin('0427'), '0427')
  assert.throws(() => validateLockPin('427'), /four-digit PIN/)
  assert.throws(() => validateLockPin('12a4'), /four-digit PIN/)
  assert.deepEqual(validatePasswordChange({
    currentPassword: 'old password',
    newPassword: 'Aa1!bc',
  }), {
    currentPassword: 'old password',
    newPassword: 'Aa1!bc',
  })
  assert.throws(() => validatePasswordChange({ newPassword: 'Aa1!bc' }), /current password/)
  assert.equal(validateNewPassword('Aa1!bc'), 'Aa1!bc')
  assert.throws(() => validateNewPassword('Aa1!b'), /at least 6 characters/)
  assert.throws(() => validateNewPassword('aa1!bc'), /uppercase letter/)
  assert.throws(() => validateNewPassword('Aabc!d'), /number/)
  assert.throws(() => validateNewPassword('Aa12bc'), /special character/)
  assert.throws(() => validateNewPassword(`Aa1!${'a'.repeat(253)}`), /no more than 256 characters/)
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

test('login remains available until the optional birthday photo column is migrated', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY

  const profileRequests = []
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = String(input)
    if (url.includes('/auth/v1/token')) {
      return Response.json({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 3600,
        user: { id: 'manager-id' },
      })
    }
    if (url.includes('/rest/v1/user_profiles')) {
      profileRequests.push(new URL(url).searchParams.get('select'))
      if (profileRequests.at(-1).includes('birthday_photo_url')) {
        return Response.json({
          code: '42703',
          message: 'column user_profiles.birthday_photo_url does not exist',
        }, { status: 400 })
      }
      return Response.json([{
        id: 'manager-id',
        display_name: 'Ada Manager',
        role: 'admin',
        status: 'active',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const session = await signIn({ identifier: 'ada@daystar.org', password: 'secret' })
    assert.equal(profileRequests.length, 2)
    assert.equal(session.user.role, 'admin')
    assert.equal(session.user.birthdayPhotoUrl, null)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('worker ID login authenticates using the worker email and returns the worker ID', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    requests.push({ url, options })
    if (url.includes('worker_id=eq.DSW-000042')) {
      return Response.json([{
        email: 'worker@daystar.org',
        phone: '+2348012345678',
        role: 'worker',
        status: 'active',
      }])
    }
    if (url.includes('/auth/v1/token')) {
      return Response.json({
        access_token: 'worker-access-token',
        refresh_token: 'worker-refresh-token',
        expires_in: 3600,
        user: { id: 'worker-user-id' },
      })
    }
    if (url.includes('/rest/v1/user_profiles')) {
      return Response.json([{
        id: 'worker-user-id',
        display_name: 'Ada Worker',
        phone: '+2348012345678',
        email: 'worker@daystar.org',
        worker_id: 'DSW-000042',
        role: 'worker',
        status: 'active',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const session = await signIn({ identifier: 'DSW-000042', password: 'secret' })
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      email: 'worker@daystar.org',
      password: 'secret',
    })
    assert.equal(session.user.role, 'worker')
    assert.equal(session.user.workerId, 'DSW-000042')
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('sign-in code requests use Supabase Auth without creating new accounts', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  let requestBody
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    if (String(input).includes('/auth/v1/otp')) {
      requestBody = JSON.parse(options.body)
      return Response.json({ message_id: 'message-id' })
    }
    throw new Error(`Unexpected request: ${String(input)}`)
  })

  try {
    assert.deepEqual(
      await requestSignInCode({ identifier: 'ada@daystar.org' }),
      { sent: true },
    )
    assert.deepEqual(requestBody, { email: 'ada@daystar.org', create_user: false })
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('phone sign-in code verification uses the SMS channel', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  let verificationBody
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    if (url.includes('/auth/v1/verify')) {
      verificationBody = JSON.parse(options.body)
      return Response.json({
        access_token: 'phone-access-token',
        refresh_token: 'phone-refresh-token',
        expires_in: 3600,
        user: { id: 'phone-user-id' },
      })
    }
    if (url.includes('/rest/v1/user_profiles')) {
      return Response.json([{
        id: 'phone-user-id',
        display_name: 'Ada Member',
        phone: '+2348012345678',
        email: null,
        worker_id: null,
        role: 'member',
        status: 'active',
      }])
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const session = await verifySignInCode({
      identifier: '+2348012345678',
      code: '123456',
    })
    assert.deepEqual(verificationBody, {
      phone: '+2348012345678',
      token: '123456',
      type: 'sms',
    })
    assert.equal(session.user.role, 'member')
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('sign out revokes all Supabase sessions and accepts its empty 204 response', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  let requestUrl
  let authorization
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    requestUrl = String(input)
    authorization = options.headers.authorization
    return new Response(null, { status: 204 })
  })

  try {
    await signOut('access-token')
    assert.equal(requestUrl, 'https://daystar.example/auth/v1/logout?scope=global')
    assert.equal(authorization, 'Bearer access-token')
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

test('first password setup requires lock PIN creation', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  let profileUpdate
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    if (url.includes('/rest/v1/user_lock_pins')) return Response.json([])
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'manager-id' })
    if (url.includes('/rest/v1/user_profiles')) {
      profileUpdate = JSON.parse(options.body)
      return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await changeOwnPassword('access-token', {
      id: 'manager-id',
      password: 'Aa1!bc',
    })
    assert.equal(result.lockPinRequired, true)
    assert.equal(profileUpdate.must_change_password, false)
    assert.equal(profileUpdate.lock_pin_required, true)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('Settings password change verifies the current password before updating', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = String(input)
    requests.push({ url, options })
    if (url.includes('/auth/v1/token')) {
      return new Response(JSON.stringify({ msg: 'Invalid login credentials' }), { status: 400 })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    await assert.rejects(
      changeOwnPasswordWithCurrent('access-token', {
        id: 'manager-id',
        email: 'ada@daystar.org',
      }, {
        currentPassword: 'wrong password',
        newPassword: 'Aa1!bc',
      }),
      /current password is incorrect/,
    )
    assert.equal(requests.length, 1)
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      email: 'ada@daystar.org',
      password: 'wrong password',
    })
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('lock PIN recovery verifies the current account password with Supabase Auth', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_ANON_KEY = 'test-anon-key'
  let request
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    request = { url: String(input), options }
    return Response.json({ user: { id: 'manager-id' } })
  })

  try {
    await verifyOwnPassword({
      id: 'manager-id',
      email: 'ada@daystar.org',
    }, 'legacy password')
    assert.equal(request.url, 'https://daystar.example/auth/v1/token?grant_type=password')
    assert.deepEqual(JSON.parse(request.options.body), {
      email: 'ada@daystar.org',
      password: 'legacy password',
    })
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
