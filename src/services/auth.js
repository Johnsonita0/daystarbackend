import { HttpError } from '../utils/http.js'
import { validateLoginCredentials } from '../validators/auth.js'
import { getSupabaseConfig, supabaseAuthenticatedRestRequest } from './supabase.js'

function authConfig() {
  return getSupabaseConfig({ requireAnonKey: true, requireServiceRoleKey: false })
}

async function requestAuth(path, { method = 'GET', body, accessToken, invalidMessage } = {}) {
  const { url, anonKey } = authConfig()
  let response
  try {
    response = await fetch(`${url}/auth/v1/${path}`, {
      method,
      headers: {
        apikey: anonKey,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    console.error('Supabase authentication request failed:', error)
    throw new HttpError(502, 'Authentication is temporarily unavailable.')
  }

  let payload = {}
  try {
    payload = await response.json()
  } catch {
    if (response.ok) throw new HttpError(502, 'Authentication returned an invalid response.')
  }

  if (!response.ok) {
    if (response.status === 429) throw new HttpError(429, 'Too many attempts. Please wait and try again.')
    if ([400, 401, 403].includes(response.status)) {
      throw new HttpError(401, invalidMessage ?? 'Your session is invalid or has expired. Sign in again.')
    }
    console.error('Supabase authentication failed with status:', response.status)
    throw new HttpError(502, 'Authentication is temporarily unavailable.')
  }

  return payload
}

async function getProfile(userId, accessToken) {
  const response = await supabaseAuthenticatedRestRequest('user_profiles', {
    query: {
      select: 'id,display_name,phone,email,role,status',
      id: `eq.${userId}`,
      limit: '1',
    },
    accessToken,
  })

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
  if (!profile || !['admin', 'worker', 'member'].includes(profile.role)) {
    throw new HttpError(403, 'Your Daystar role is not set up. Contact the parish administrator.')
  }
  if (profile.status !== 'active') {
    throw new HttpError(403, 'Your Daystar account is not active. Contact the parish administrator.')
  }

  return {
    id: profile.id,
    displayName: profile.display_name,
    phone: profile.phone,
    email: profile.email,
    role: profile.role,
  }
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
  const credentials = validateLoginCredentials(body)
  const authResponse = await requestAuth('token?grant_type=password', {
    method: 'POST',
    body: credentials,
    invalidMessage: 'The email/phone number or password is incorrect.',
  })

  if (!authResponse.user?.id) throw new HttpError(502, 'Authentication returned an invalid account.')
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
  await requestAuth('logout', { method: 'POST', accessToken })
}
