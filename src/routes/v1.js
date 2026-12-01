import { createBusinessSubmission, getBusinesses } from '../controllers/businesses.js'
import { getMemberDashboard } from '../controllers/dashboard.js'
import {
  assignDepartmentMember,
  createAdminAd,
  createAdminContent,
  createAdminDepartment,
  getAdminLiveStream,
  getPublicLiveStream,
  listAdminAds,
  listAdminContent,
  listAdminDepartments,
  listPublishedContent,
  removeDepartmentMember,
  searchAdminMembers,
  updateAdminAdStatus,
  updateAdminContentStatus,
  updateAdminLiveStream,
  updateAdminMember,
} from '../services/admin-management.js'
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

  if (requestUrl.pathname === '/api/v1/content' && request.method === 'GET') {
    sendJson(response, 200, {
      data: await listPublishedContent(requestUrl.searchParams.get('type') || ''),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/live-stream' && request.method === 'GET') {
    sendJson(response, 200, { data: await getPublicLiveStream() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/dashboard' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getAdminDashboard() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await searchAdminMembers(
        requestUrl.searchParams.get('search') || '',
        requestUrl.searchParams.get('limit') || '30',
      ),
    })
    return
  }

  const memberProfile = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})$/i,
  )
  if (memberProfile && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminMember(memberProfile[1], await readJsonBody(request), admin.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/departments' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminDepartments() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/departments' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminDepartment(await readJsonBody(request), admin.id),
    })
    return
  }

  const departmentMember = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/departments\/([0-9a-f-]{36})\/members\/([0-9a-f-]{36})$/i,
  )
  if (departmentMember && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await assignDepartmentMember(
        departmentMember[1],
        departmentMember[2],
        await readJsonBody(request),
      ),
    })
    return
  }
  if (departmentMember && request.method === 'DELETE') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await removeDepartmentMember(departmentMember[1], departmentMember[2]),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/ads' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminAds() })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/ads' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminAd(await readJsonBody(request), admin.id),
    })
    return
  }

  const adminAd = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/ads\/([0-9a-f-]{36})\/status$/i,
  )
  if (adminAd && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    sendJson(response, 200, { data: await updateAdminAdStatus(adminAd[1], body.status) })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/content' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await listAdminContent(requestUrl.searchParams.get('type') || ''),
    })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/content' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminContent(await readJsonBody(request, 64_000), admin.id),
    })
    return
  }

  const adminContent = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/content\/([0-9a-f-]{36})\/status$/i,
  )
  if (adminContent && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    sendJson(response, 200, {
      data: await updateAdminContentStatus(adminContent[1], body.status),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/live-stream' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getAdminLiveStream() })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/live-stream' && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminLiveStream(await readJsonBody(request), admin.id),
    })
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
    requestUrl.pathname === '/api/v1/content' ||
    requestUrl.pathname === '/api/v1/live-stream' ||
    requestUrl.pathname.startsWith('/api/v1/auth/') ||
    requestUrl.pathname.startsWith('/api/v1/admin/')
  ) {
    throw new HttpError(405, 'Method not allowed.')
  }

  sendJson(response, 404, { error: 'Not found.' })
}
