import { HttpError } from '../utils/http.js'

export async function requireMember(request) {
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseKey) {
    if (process.env.VERCEL || supabaseUrl || supabaseKey) {
      throw new HttpError(503, 'Member authentication is not configured.')
    }
    return null
  }

  const authorization = request.headers.authorization ?? ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) throw new HttpError(401, 'Sign in is required to submit a business listing.')

  let response
  try {
    response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: {
        apikey: supabaseKey,
        authorization: `Bearer ${token}`,
      },
    })
  } catch (error) {
    console.error('Supabase member authentication request failed:', error)
    throw new HttpError(502, 'Member authentication is temporarily unavailable.')
  }

  if (response.status === 401 || response.status === 403) {
    throw new HttpError(401, 'Your session is invalid or has expired. Sign in again.')
  }
  if (!response.ok) {
    console.error('Supabase member authentication failed with status:', response.status)
    throw new HttpError(502, 'Member authentication is temporarily unavailable.')
  }

  const user = await response.json()
  if (!user.id) throw new HttpError(401, 'Your session is invalid. Sign in again.')
  return user.id
}
