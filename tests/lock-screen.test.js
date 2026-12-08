import assert from 'node:assert/strict'
import test from 'node:test'
import { getLockPinStatus, resetLockPin, saveLockPin, verifyLockPin } from '../src/services/lock-screen.js'

function mockPinStorage(t) {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  let record = null
  const profileUpdates = []

  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = String(input)
    const method = options.method || 'GET'
    if (url.includes('/rest/v1/user_lock_pins')) {
      if (method === 'GET') return Response.json(record ? [record] : [])
      if (method === 'POST') {
        record = JSON.parse(options.body)
        return new Response(null, { status: 204 })
      }
      if (method === 'PATCH') {
        Object.assign(record, JSON.parse(options.body))
        return new Response(null, { status: 204 })
      }
    }
    if (url.includes('/rest/v1/user_profiles') && method === 'PATCH') {
      profileUpdates.push(JSON.parse(options.body))
      return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected request: ${method} ${url}`)
  })

  t.after(() => {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  return {
    get record() { return record },
    profileUpdates,
  }
}

test('lock PINs are salted and hashed in Supabase, and can be changed and verified', async (t) => {
  const storage = mockPinStorage(t)
  const profileId = '98b0e2b2-ec59-45f2-a728-94883a058013'

  assert.deepEqual(await getLockPinStatus(profileId), { hasPin: false })
  assert.deepEqual(await saveLockPin(profileId, { pin: '0427' }), {
    hasPin: true,
    lockPinRequired: false,
  })
  const firstSalt = storage.record.pin_salt
  assert.notEqual(storage.record.pin_hash, '0427')
  assert.notEqual(storage.record.pin_salt, '0427')
  assert.match(storage.record.pin_hash, /^[a-f0-9]{128}$/)
  assert.match(firstSalt, /^[a-f0-9]{32}$/)
  assert.equal('pin' in storage.record, false)
  assert.deepEqual(storage.profileUpdates, [{ lock_pin_required: false, updated_at: storage.profileUpdates[0].updated_at }])
  assert.deepEqual(await verifyLockPin(profileId, '0427'), { verified: true })

  await saveLockPin(profileId, { currentPin: '0427', pin: '5628' })
  assert.notEqual(storage.record.pin_salt, firstSalt)
  await assert.rejects(verifyLockPin(profileId, '0427'), /incorrect/)
  assert.deepEqual(await verifyLockPin(profileId, '5628'), { verified: true })

  await resetLockPin(profileId, { pin: '2384' })
  assert.notEqual(storage.record.pin_salt, firstSalt)
  await assert.rejects(verifyLockPin(profileId, '5628'), /incorrect/)
  assert.deepEqual(await verifyLockPin(profileId, '2384'), { verified: true })
})

test('five incorrect lock PIN attempts lock verification for one minute', async (t) => {
  const storage = mockPinStorage(t)
  const profileId = '98b0e2b2-ec59-45f2-a728-94883a058014'
  await saveLockPin(profileId, { pin: '0427' })

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await assert.rejects(verifyLockPin(profileId, '9999'), /incorrect/)
  }
  await assert.rejects(verifyLockPin(profileId, '9999'), /Wait one minute/)
  await assert.rejects(verifyLockPin(profileId, '0427'), /Wait one minute/)
})

test('lock PIN reset is only available after a PIN has been created', async (t) => {
  mockPinStorage(t)
  await assert.rejects(
    resetLockPin('98b0e2b2-ec59-45f2-a728-94883a058015', { pin: '2384' }),
    /has not been created/,
  )
})