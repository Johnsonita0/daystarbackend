import { HttpError } from '../utils/http.js'
import { getSignedInUser } from '../services/auth.js'
import { isAdminRole } from '../utils/roles.js'

export async function requireAuthenticatedUser(request) {
  const authorization = request.headers.authorization ?? ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) throw new HttpError(401, 'Sign in is required.')
  return getSignedInUser(token)
}

export async function requireRole(request, role) {
  const user = await requireAuthenticatedUser(request)
  if (user.mustChangePassword) {
    throw new HttpError(403, 'Set a new password before accessing your Daystar workspace.')
  }
  if (user.role !== role && !(role === 'admin' && isAdminRole(user.role))) {
    throw new HttpError(403, 'You do not have permission to access this page.')
  }
  return user
}

export async function requireMember(request) {
  const hasAnySupabaseConfig = Boolean(
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  )

  if (!hasAnySupabaseConfig && !process.env.VERCEL) return null

  const user = await requireAuthenticatedUser(request)
  if (user.mustChangePassword) {
    throw new HttpError(403, 'Set a new password before accessing your Daystar workspace.')
  }
  return user.id
}
