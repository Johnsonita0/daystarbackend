import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import { validateLockPin } from '../validators/auth.js'
import { supabaseRestRequest } from './supabase.js'

const lockPinTable = 'user_lock_pins'
const maxFailedAttempts = 5
const lockDurationMs = 60_000

async function readRows(response, message) {
  if (!response.ok) {
    let error
    try {
      error = await response.clone().json()
    } catch {
      error = null
    }
    if (error?.code === '42P01') {
      throw new HttpError(503, 'The lock PIN database is not set up. Apply the lock screen PIN migration.')
    }
    console.error('Lock PIN storage request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid PIN response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

async function getPinRecord(profileId) {
  const response = await supabaseRestRequest(lockPinTable, {
    query: {
      select: 'profile_id,pin_salt,pin_hash,failed_attempts,locked_until',
      profile_id: `eq.${profileId}`,
      limit: '1',
    },
  })
  return (await readRows(response, 'The lock PIN could not be checked.'))[0] || null
}

function derivePinHash(pin, salt) {
  return scryptSync(pin, salt, 64).toString('hex')
}

function matchesPin(pin, record) {
  const expected = Buffer.from(record.pin_hash, 'hex')
  const actual = Buffer.from(derivePinHash(pin, record.pin_salt), 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

async function patchPinRecord(profileId, changes, message) {
  const response = await supabaseRestRequest(lockPinTable, {
    method: 'PATCH',
    query: { profile_id: `eq.${profileId}` },
    body: changes,
    prefer: 'return=minimal',
  })
  if (!response.ok) await readRows(response, message)
}

async function rejectIncorrectPin(profileId, record) {
  const failedAttempts = Number(record.failed_attempts) + 1
  const isLocked = failedAttempts >= maxFailedAttempts
  await patchPinRecord(profileId, {
    failed_attempts: isLocked ? 0 : failedAttempts,
    locked_until: isLocked ? new Date(Date.now() + lockDurationMs).toISOString() : null,
  }, 'The PIN attempt could not be recorded.')
  throw new HttpError(isLocked ? 429 : 401, isLocked
    ? 'Too many incorrect PIN attempts. Wait one minute and try again.'
    : 'That PIN is incorrect.')
}

function assertNotLocked(record) {
  const lockedUntil = record.locked_until ? Date.parse(record.locked_until) : 0
  if (lockedUntil > Date.now()) {
    throw new HttpError(429, 'Too many incorrect PIN attempts. Wait one minute and try again.')
  }
}

async function verifyCurrentPin(profileId, value, record) {
  const pin = validateLockPin(value)
  assertNotLocked(record)
  if (!matchesPin(pin, record)) await rejectIncorrectPin(profileId, record)
}

async function storePin(profileId, pin) {
  const pinSalt = randomBytes(16).toString('hex')
  const response = await supabaseRestRequest(lockPinTable, {
    method: 'POST',
    query: { on_conflict: 'profile_id' },
    body: {
      profile_id: profileId,
      pin_salt: pinSalt,
      pin_hash: derivePinHash(pin, pinSalt),
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=minimal',
  })
  if (!response.ok) await readRows(response, 'The lock PIN could not be saved.')

  const profileResponse = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: { lock_pin_required: false, updated_at: new Date().toISOString() },
    prefer: 'return=minimal',
  })
  if (!profileResponse.ok) {
    await readRows(profileResponse, 'The lock PIN was saved, but account setup could not be completed.')
  }
  return { hasPin: true, lockPinRequired: false }
}

export async function getLockPinStatus(profileId) {
  const record = await getPinRecord(profileId)
  return { hasPin: Boolean(record) }
}

export async function saveLockPin(profileId, body) {
  const pin = validateLockPin(body.pin)
  const existing = await getPinRecord(profileId)
  if (existing) {
    if (!body.currentPin) throw new HttpError(401, 'Enter your current lock PIN to change it.')
    await verifyCurrentPin(profileId, body.currentPin, existing)
  }

  return storePin(profileId, pin)
}

export async function setAdminLockPin(profileId, value) {
  const pin = validateLockPin(value)
  return storePin(profileId, pin)
}

export async function resetLockPin(profileId, body) {
  const pin = validateLockPin(body.pin)
  const existing = await getPinRecord(profileId)
  if (!existing) throw new HttpError(409, 'A lock PIN has not been created for this account.')
  return storePin(profileId, pin)
}

export async function verifyLockPin(profileId, value) {
  const pin = validateLockPin(value)
  const record = await getPinRecord(profileId)
  if (!record) throw new HttpError(409, 'A lock PIN has not been created for this account.')
  assertNotLocked(record)
  if (!matchesPin(pin, record)) await rejectIncorrectPin(profileId, record)

  if (record.failed_attempts || record.locked_until) {
    await patchPinRecord(profileId, { failed_attempts: 0, locked_until: null }, 'The PIN could not be verified.')
  }
  return { verified: true }
}