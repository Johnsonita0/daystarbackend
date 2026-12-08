import { listBusinesses, submitBusinessListing } from '../services/businesses.js'
import { sendJson, sendPublicJson } from '../utils/http.js'

export async function getBusinesses(requestUrl, response) {
  const search = requestUrl.searchParams.get('search') ?? ''
  const category = requestUrl.searchParams.get('category') ?? ''
  const businesses = await listBusinesses({ search, category })
  sendPublicJson(response, 200, { data: businesses }, 30)
}

export async function createBusinessSubmission(request, response, readJsonBody, memberId) {
  const body = await readJsonBody(request)
  const submission = await submitBusinessListing(
    {
      name: body.name,
      category: body.category,
      description: body.description,
    },
    memberId,
  )
  sendJson(response, 201, { data: submission })
}
