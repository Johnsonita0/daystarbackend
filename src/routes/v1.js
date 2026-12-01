import { createBusinessSubmission, getBusinesses } from '../controllers/businesses.js'
import { getMemberDashboard } from '../controllers/dashboard.js'
import { requireMember } from '../middleware/authentication.js'
import { HttpError, readJsonBody, sendJson } from '../utils/http.js'

export async function handleV1Route(request, response, requestUrl) {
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
    requestUrl.pathname === '/api/v1/business-submissions'
  ) {
    throw new HttpError(405, 'Method not allowed.')
  }

  sendJson(response, 404, { error: 'Not found.' })
}
