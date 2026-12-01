import { createBusinessSubmission, getBusinesses } from '../controllers/businesses.js'
import { getMemberDashboard } from '../controllers/dashboard.js'
import { getAdminDashboard, reviewBusinessAd } from '../services/admin.js'
import { refreshSession, signIn, signOut } from '../services/auth.js'
import { listAdvertisements } from '../services/businesses.js'
import { requireAuthenticatedUser, requireMember, requireRole } from '../middleware/authentication.js'
import { HttpError, readJsonBody, sendJson } from '../utils/http.js'

export async function handleV1Route(request, response, requestUrl) {
  if (requestUrl.pathname === '/api/v1/auth/login' && request.method === 'POST') {
    const session = await signIn(await readJsonBody(request))
    sendJson(response, 200, { data: session })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/me' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: user })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/refresh' && request.method === 'POST') {
    const body = await readJsonBody(request)
    const session = await refreshSession(body.refreshToken)
    sendJson(response, 200, { data: session })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/logout' && request.method === 'POST') {
    const authorization = request.headers.authorization ?? ''
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) throw new HttpError(401, 'Sign in is required.')
    await signOut(token)
    sendJson(response, 200, { data: { signedOut: true } })
    return
  }

  if (requestUrl.pathname === '/api/v1/advertisements' && request.method === 'GET') {
    sendJson(response, 200, { data: await listAdvertisements() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/dashboard' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getAdminDashboard() })
    return
  }

  const businessAdReview = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/business-submissions\/([0-9a-f-]{36})\/status$/i,
  )
  if (businessAdReview && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    const result = await reviewBusinessAd(businessAdReview[1], body.status, admin.id)
    sendJson(response, 200, { data: result })
    return
  }

  if (requestUrl.pathname === '/api/v1/dashboard' && request.method === 'GET') {
    await getMemberDashboard(response)
    return
  }

  if (requestUrl.pathname === '/api/v1/businesses' && request.method === 'GET') {
    await getBusinesses(requestUrl, response)
    return
  }

  if (requestUrl.pathname === '/api/v1/business-submissions' && request.method === 'POST') {
    const memberId = await requireMember(request)
    await createBusinessSubmission(request, response, readJsonBody, memberId)
    return
  }

  if (
    requestUrl.pathname === '/api/v1/dashboard' ||
    requestUrl.pathname === '/api/v1/businesses' ||
    requestUrl.pathname === '/api/v1/business-submissions' ||
    requestUrl.pathname === '/api/v1/advertisements' ||
    requestUrl.pathname.startsWith('/api/v1/auth/') ||
    requestUrl.pathname.startsWith('/api/v1/admin/')
  ) {
    throw new HttpError(405, 'Method not allowed.')
  }

  sendJson(response, 404, { error: 'Not found.' })
}
