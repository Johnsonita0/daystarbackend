import { fetchWithTimeout, HttpError } from '../utils/http.js'
import {
  validateLoginCredentials,
  validatePasswordChange,
  validateSignInCodeRequest,
  validateSignInCodeVerification,
} from '../validators/auth.js'
import {
  getSupabaseConfig,
  supabaseAuthenticatedRestRequest,
  supabaseRestRequest,
} from './supabase.js'
import { getLockPinStatus } from './lock-screen.js'
import { sendPasswordChangedNotification } from './transactional-email.js'

function authConfig() {
  return getSupabaseConfig({ requireAnonKey: true, requireServiceRoleKey: false })
}

async function requestAuth(path, { method = 'GET', body, accessToken, invalidMessage } = {}) {
  const { url, anonKey } = authConfig()
  let response
  try {
    response = await fetchWithTimeout(`${url}/auth/v1/${path}`, {
      method,
      headers: {
        apikey: anonKey,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase authentication request failed:', error)
    throw new HttpError(502, 'Authentication is temporarily unavailable.')
  }

  let payload = {}
  let responseBody = ''
  try {
    responseBody = await response.text()
  } catch {
    if (response.ok) throw new HttpError(502, 'Authentication returned an invalid response.')
  }

  if (responseBody.trim()) {
    try {
      payload = JSON.parse(responseBody)
    } catch {
      if (response.ok) throw new HttpError(502, 'Authentication returned an invalid response.')
    }
  } else if (response.ok) {
    return {}
  }

  if (!response.ok) {
    if (response.status === 429) throw new HttpError(429, 'Too many attempts. Please wait and try again.')
    if (method === 'PUT' && path === 'user' && [400, 422].includes(response.status)) {
      throw new HttpError(400, 'The new password does not meet the account security requirements.')
    }
    if ([400, 401, 403].includes(response.status)) {
      throw new HttpError(401, invalidMessage ?? 'Your session is invalid or has expired. Sign in again.')
    }
    console.error('Supabase authentication failed with status:', response.status)
    throw new HttpError(502, 'Authentication is temporarily unavailable.')
  }

  return payload
}

async function getProfile(userId, accessToken) {
  const queryProfile = (includeBirthdayPhoto, includeLockPinRequired = true) => supabaseAuthenticatedRestRequest('user_profiles', {
    query: {
      select: [
        'id', 'display_name', 'phone', 'email', 'worker_id', 'role', 'status',
        'must_change_password', 'avatar_url', 'birth_date',
        ...(includeBirthdayPhoto ? ['birthday_photo_url'] : []),
        ...(includeLockPinRequired ? ['lock_pin_required'] : []),
        'created_at',
      ].join(','),
      id: `eq.${userId}`,
      limit: '1',
    },
    accessToken,
  })
  let includeBirthdayPhoto = true
  let includeLockPinRequired = true
  let response = await queryProfile(includeBirthdayPhoto)
  for (let attempt = 0; !response.ok && response.status === 400 && attempt < 2; attempt += 1) {
    let error
    try {
      error = await response.clone().json()
    } catch {
      error = null
    }
    if (error?.code === '42703' && String(error.message).includes('birthday_photo_url')) {
      console.error('Birthday photo database column is missing; apply the updated birthdays migration.')
      includeBirthdayPhoto = false
    } else if (error?.code === '42703' && String(error.message).includes('lock_pin_required')) {
      console.error('Lock PIN profile column is missing; apply the lock screen PIN migration.')
      includeLockPinRequired = false
    } else {
      break
    }
    response = await queryProfile(includeBirthdayPhoto, includeLockPinRequired)
  }

  if (!response.ok) {
    console.error('Supabase user profile lookup failed with status:', response.status)
    throw new HttpError(502, 'Your Daystar account could not be verified.')
  }

  let profiles
  try {
    profiles = await response.json()
  } catch {
    throw new HttpError(502, 'Your Daystar account could not be verified.')
  }

  const profile = profiles[0]
  if (!profile || !['admin', 'assistant_pastor', 'worker', 'member'].includes(profile.role)) {
    throw new HttpError(403, 'Your Daystar role is not set up. Contact the parish administrator.')
  }
  if (profile.status === 'pending') {
    throw new HttpError(403, 'Your Daystar account is awaiting administrator approval.')
  }
  if (profile.status !== 'active') {
    throw new HttpError(403, 'Your Daystar account is not active. Contact the parish administrator.')
  }

  return {
    id: profile.id,
    displayName: profile.display_name,
    phone: profile.phone,
    email: profile.email,
    workerId: profile.worker_id,
    role: profile.role,
    mustChangePassword: profile.must_change_password === true,
    lockPinRequired: profile.lock_pin_required === true,
    avatarUrl: profile.avatar_url,
    birthDate: profile.birth_date,
    birthdayPhotoUrl: includeBirthdayPhoto ? profile.birthday_photo_url : null,
    createdAt: profile.created_at,
  }
}

async function findWorkerById(workerId) {
  const response = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,email,phone,role,status',
      worker_id: `eq.${workerId}`,
      limit: '1',
    },
  })
  if (!response.ok) {
    console.error('Worker ID lookup failed with status:', response.status)
    throw new HttpError(502, 'The worker account could not be verified.')
  }
  let rows
  try {
    rows = await response.json()
  } catch {
    throw new HttpError(502, 'The worker account could not be verified.')
  }
  const worker = rows[0]
  return worker?.role === 'worker' && worker.status === 'active' ? worker : null
}

async function credentialsForIdentifier(identifier, password) {
  if (!identifier.workerId) return { ...identifier, password }
  const worker = await findWorkerById(identifier.workerId)
  if (!worker) throw new HttpError(401, 'The worker ID or password is incorrect.')
  const contact = worker.email ? { email: worker.email } : worker.phone ? { phone: worker.phone } : null
  if (!contact) throw new HttpError(401, 'The worker ID or password is incorrect.')
  return { ...contact, password }
}

export async function verifyOwnPassword(user, currentPassword) {
  if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 256) {
    throw new HttpError(400, 'Enter your current password.')
  }
  const identifier = user.workerId
    ? { workerId: user.workerId }
    : user.email
      ? { email: user.email }
      : { phone: user.phone }
  const credentials = await credentialsForIdentifier(identifier, currentPassword)
  const verified = await requestAuth('token?grant_type=password', {
    method: 'POST',
    body: credentials,
    invalidMessage: 'Your current password is incorrect.',
  })
  if (verified.user?.id !== user.id) throw new HttpError(401, 'Your current password is incorrect.')
}

async function contactForIdentifier(identifier) {
  if (identifier.email) return { email: identifier.email, type: 'email' }
  if (identifier.phone) return { phone: identifier.phone, type: 'sms' }
  const worker = await findWorkerById(identifier.workerId)
  if (!worker) return null
  if (worker.email) return { email: worker.email, type: 'email' }
  if (worker.phone) return { phone: worker.phone, type: 'sms' }
  return null
}

function createSession(authResponse, user) {
  if (!authResponse.access_token || !authResponse.refresh_token) {
    throw new HttpError(502, 'Authentication returned an incomplete session.')
  }

  const expiresIn = Number(authResponse.expires_in) || 3600
  return {
    accessToken: authResponse.access_token,
    refreshToken: authResponse.refresh_token,
    expiresAt: authResponse.expires_at
      ? Number(authResponse.expires_at) * 1000
      : Date.now() + expiresIn * 1000,
    user,
  }
}

export async function signIn(body) {
  const validatedCredentials = validateLoginCredentials(body)
  const { password } = validatedCredentials
  const credentials = await credentialsForIdentifier(validatedCredentials, password)
  const authResponse = await requestAuth('token?grant_type=password', {
    method: 'POST',
    body: credentials,
    invalidMessage: 'The email/phone number or password is incorrect.',
  })

  if (!authResponse.user?.id) throw new HttpError(502, 'Authentication returned an invalid account.')
  const user = await getProfile(authResponse.user.id, authResponse.access_token)
  return createSession(authResponse, user)
}

export async function requestSignInCode(body) {
  const identifier = validateSignInCodeRequest(body)
  const contact = await contactForIdentifier(identifier)
  if (!contact) return { sent: true }

  try {
    await requestAuth('otp', {
      method: 'POST',
      body: {
        ...(contact.email ? { email: contact.email } : { phone: contact.phone }),
        create_user: false,
      },
      invalidMessage: 'A sign-in code could not be sent for this account.',
    })
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) return { sent: true }
    throw error
  }
  return { sent: true }
}

export async function verifySignInCode(body) {
  const { code, ...identifier } = validateSignInCodeVerification(body)
  const contact = await contactForIdentifier(identifier)
  if (!contact) throw new HttpError(401, 'The sign-in code is incorrect or expired.')
  const authResponse = await requestAuth('verify', {
    method: 'POST',
    body: {
      ...(contact.email ? { email: contact.email } : { phone: contact.phone }),
      token: code,
      type: contact.type,
    },
    invalidMessage: 'The sign-in code is incorrect or expired.',
  })
  if (!authResponse.user?.id) throw new HttpError(401, 'The sign-in code is incorrect or expired.')
  const user = await getProfile(authResponse.user.id, authResponse.access_token)
  return createSession(authResponse, user)
}

export async function getSignedInUser(accessToken) {
  const authUser = await requestAuth('user', {
    accessToken,
    invalidMessage: 'Your session has expired. Sign in again.',
  })
  if (!authUser.id) throw new HttpError(401, 'Your session is invalid. Sign in again.')
  return getProfile(authUser.id, accessToken)
}

export async function refreshSession(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
    throw new HttpError(400, 'A refresh token is required.')
  }
  const authResponse = await requestAuth('token?grant_type=refresh_token', {
    method: 'POST',
    body: { refresh_token: refreshToken },
    invalidMessage: 'Your session has expired. Sign in again.',
  })
  if (!authResponse.user?.id) throw new HttpError(401, 'Your session is invalid. Sign in again.')
  const user = await getProfile(authResponse.user.id, authResponse.access_token)
  return createSession(authResponse, user)
}

export async function signOut(accessToken) {
  if (!accessToken) return
  await requestAuth('logout?scope=global', { method: 'POST', accessToken })
}

export async function changeOwnPassword(accessToken, user) {
  const { url, serviceRoleKey } = getSupabaseConfig()
  const { hasPin } = await getLockPinStatus(user.id)
  const lockPinRequired = !hasPin
  const response = await requestAuth('user', {
    method: 'PUT',
    body: { password: user.password },
    accessToken,
    invalidMessage: 'Your session has expired. Sign in again.',
  })

  if (!response.id) throw new HttpError(502, 'The password update returned an invalid response.')

  let profileResponse
  try {
    profileResponse = await fetchWithTimeout(`${url}/rest/v1/user_profiles?id=eq.${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        'accept-profile': 'main',
        'content-profile': 'main',
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({
        must_change_password: false,
        lock_pin_required: lockPinRequired,
        updated_at: new Date().toISOString(),
      }),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase password-change flag update failed:', error)
    throw new HttpError(502, 'Your password changed, but account setup could not be completed. Contact the parish administrator.')
  }

  if (!profileResponse.ok) {
    console.error('Supabase password-change flag update failed with status:', profileResponse.status)
    throw new HttpError(502, 'Your password changed, but account setup could not be completed. Contact the parish administrator.')
  }

  let emailNotification
  try {
    emailNotification = await sendPasswordChangedNotification(user)
  } catch (error) {
    console.error('Password-change email notification failed:', error)
    emailNotification = { sent: false, reason: 'delivery_failed' }
  }

  return { id: user.id, mustChangePassword: false, lockPinRequired, emailNotification }
}

export async function changeOwnPasswordWithCurrent(accessToken, user, body) {
  const { currentPassword, newPassword } = validatePasswordChange(body)
  await verifyOwnPassword(user, currentPassword)

  const response = await requestAuth('user', {
    method: 'PUT',
    body: { password: newPassword },
    accessToken,
    invalidMessage: 'Your session has expired. Sign in again.',
  })
  if (!response.id) throw new HttpError(502, 'The password update returned an invalid response.')

  let emailNotification
  try {
    emailNotification = await sendPasswordChangedNotification(user)
  } catch (error) {
    console.error('Password-change email notification failed:', error)
    emailNotification = { sent: false, reason: 'delivery_failed' }
  }
  return { updated: true, emailNotification }
}
