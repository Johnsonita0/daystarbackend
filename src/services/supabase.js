import { fetchWithTimeout, HttpError } from '../utils/http.js'

export function getSupabaseConfig({
  requireAnonKey = false,
  requireServiceRoleKey = true,
} = {}) {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '')
  const anonKey = process.env.SUPABASE_ANON_KEY
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || (requireServiceRoleKey && !serviceRoleKey) || (requireAnonKey && !anonKey)) {
    throw new HttpError(503, 'Supabase authentication and data storage are not configured.')
  }

  return { url, anonKey, serviceRoleKey }
}

export function getPublicRealtimeConfig() {
  const { url, anonKey } = getSupabaseConfig({
    requireAnonKey: true,
    requireServiceRoleKey: false,
  })
  return { url, anonKey }
}

export async function supabaseAuthenticatedRestRequest(resource, {
  query = {},
  accessToken,
} = {}) {
  if (!accessToken) throw new HttpError(401, 'Sign in is required.')

  const { url, anonKey } = getSupabaseConfig({
    requireAnonKey: true,
    requireServiceRoleKey: false,
  })
  const endpoint = new URL(`${url}/rest/v1/${resource}`)
  for (const [key, value] of Object.entries(query)) {
    endpoint.searchParams.set(key, value)
  }

  try {
    return await fetchWithTimeout(endpoint, {
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${accessToken}`,
        'accept-profile': 'main',
      },
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase authenticated data request failed:', error)
    throw new HttpError(502, 'The parish database is temporarily unavailable.')
  }
}

export function hasSupabaseDataConfig() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export async function supabaseRestRequest(resource, {
  method = 'GET',
  query = {},
  body,
  prefer,
  range,
} = {}) {
  const { url, serviceRoleKey } = getSupabaseConfig()
  const endpoint = new URL(`${url}/rest/v1/${resource}`)
  for (const [key, value] of Object.entries(query)) {
    endpoint.searchParams.set(key, value)
  }

  const headers = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    'accept-profile': 'main',
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    headers['content-profile'] = 'main'
  }
  if (prefer) headers.prefer = prefer
  if (range) headers.range = range

  try {
    return await fetchWithTimeout(endpoint, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase data request failed:', error)
    throw new HttpError(502, 'The parish database is temporarily unavailable.')
  }
}

export async function supabaseAuthAdminRequest(path, {
  method = 'POST',
  body,
} = {}) {
  const { url, serviceRoleKey } = getSupabaseConfig()

  try {
    return await fetchWithTimeout(`${url}/auth/v1/admin/${path}`, {
      method,
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase Auth Admin request failed:', error)
    throw new HttpError(502, 'Account management is temporarily unavailable.')
  }
}

export async function supabaseStorageRequest(path, {
  method = 'POST',
  body,
} = {}) {
  const { url, serviceRoleKey } = getSupabaseConfig()

  try {
    return await fetchWithTimeout(`${url}/storage/v1${path}`, {
      method,
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Supabase Storage request failed:', error)
    throw new HttpError(502, 'Sermon media storage is temporarily unavailable.')
  }
}
