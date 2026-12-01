import { HttpError } from '../utils/http.js'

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
    return await fetch(endpoint, {
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${accessToken}`,
        'accept-profile': 'main',
      },
    })
  } catch (error) {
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
    return await fetch(endpoint, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    console.error('Supabase data request failed:', error)
    throw new HttpError(502, 'The parish database is temporarily unavailable.')
  }
}
