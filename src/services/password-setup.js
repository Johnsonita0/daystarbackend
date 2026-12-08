import { createHash, randomBytes } from 'node:crypto'
import { getParishBrand } from '../config/parish-brand.js'
import { HttpError } from '../utils/http.js'
import { validatePasswordSetup } from '../validators/auth.js'
import { getLockPinStatus } from './lock-screen.js'
import { supabaseAuthAdminRequest, supabaseRestRequest } from './supabase.js'

const setupTokenLifetimeMs = 3 * 24 * 60 * 60 * 1000
const invalidTokenMessage = 'This password setup link is invalid, expired, or has already been used.'

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

async function readRows(response, message) {
  if (!response.ok) {
    let payload
    try {
      payload = await response.clone().json()
    } catch {
      payload = null
    }
    if (payload?.code === '42P01') {
      console.error('Password setup token table is missing; apply the password setup migration.')
      throw new HttpError(503, 'Password setup links are not configured. Contact the parish administrator.')
    }
    console.error('Password setup request failed with status:', response.status)
    throw new HttpError(502, message)
  }

  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid password setup response.')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

export async function createPasswordSetupLink(userId) {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  const response = await supabaseRestRequest('password_setup_tokens', {
    method: 'POST',
    query: { on_conflict: 'user_id' },
    body: {
      user_id: userId,
      token_hash: hashToken(token),
      expires_at: new Date(now + setupTokenLifetimeMs).toISOString(),
      consumed_at: null,
    },
    prefer: 'resolution=merge-duplicates,return=minimal',
  })
  if (!response.ok) await readRows(response, 'A password setup link could not be created.')

  return `${getParishBrand().siteUrl}/setup-password#token=${token}`
}

export async function completePasswordSetup(body) {
  const { token, newPassword } = validatePasswordSetup(body)
  const tokenHash = hashToken(token)
  const now = new Date().toISOString()
  const tokenRows = await readRows(await supabaseRestRequest('password_setup_tokens', {
    query: {
      select: 'user_id',
      token_hash: `eq.${tokenHash}`,
      expires_at: `gt.${now}`,
      consumed_at: 'is.null',
      limit: '1',
    },
  }), 'The password setup link could not be checked.')
  const userId = tokenRows[0]?.user_id
  if (!userId) throw new HttpError(400, invalidTokenMessage)

  const profileRows = await readRows(await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,status,must_change_password',
      id: `eq.${userId}`,
      limit: '1',
    },
  }), 'The account could not be checked.')
  const profile = profileRows[0]
  if (!profile || profile.status !== 'active' || profile.must_change_password !== true) {
    throw new HttpError(400, invalidTokenMessage)
  }

  const consumedRows = await readRows(await supabaseRestRequest('password_setup_tokens', {
    method: 'PATCH',
    query: {
      user_id: `eq.${userId}`,
      token_hash: `eq.${tokenHash}`,
      expires_at: `gt.${now}`,
      consumed_at: 'is.null',
    },
    body: { consumed_at: now },
    prefer: 'return=representation',
  }), 'The password setup link could not be used.')
  if (!consumedRows[0]) throw new HttpError(400, invalidTokenMessage)

  const passwordResponse = await supabaseAuthAdminRequest(`users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    body: { password: newPassword },
  })
  if (!passwordResponse.ok) {
    if ([400, 422].includes(passwordResponse.status)) {
      throw new HttpError(400, 'The new password does not meet the account security requirements.')
    }
    console.error('Password setup account update failed with status:', passwordResponse.status)
    throw new HttpError(502, 'The password could not be set. Contact the parish administrator for a new setup link.')
  }

  const { hasPin } = await getLockPinStatus(userId)
  const profileUpdateRows = await readRows(await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: {
      id: `eq.${userId}`,
      status: 'eq.active',
      must_change_password: 'eq.true',
    },
    body: {
      must_change_password: false,
      lock_pin_required: !hasPin,
      updated_at: new Date().toISOString(),
    },
    prefer: 'return=representation',
  }), 'The password was set, but account setup could not be completed.')
  if (!profileUpdateRows[0]) {
    console.error('Password setup profile update did not find an active first-login account.')
    throw new HttpError(409, 'The password was set, but account setup needs administrator assistance.')
  }

  return { completed: true }
}
