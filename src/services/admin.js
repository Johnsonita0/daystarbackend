import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'

async function getCount(resource, filters) {
  const response = await supabaseRestRequest(resource, {
    query: { select: 'id', ...filters },
    prefer: 'count=exact',
    range: '0-0',
  })
  if (!response.ok) {
    console.error('Supabase dashboard count failed with status:', response.status)
    throw new HttpError(502, 'The admin dashboard could not be loaded.')
  }

  const total = response.headers.get('content-range')?.split('/')[1]
  if (!total || total === '*') throw new HttpError(502, 'The admin dashboard returned an invalid count.')
  return Number(total)
}

async function getPendingBusinessAds() {
  const response = await supabaseRestRequest('business_submissions', {
    query: {
      select: 'id,business_name,category,description,submitted_at',
      status: 'eq.pending_review',
      order: 'submitted_at.desc',
      limit: '5',
    },
    prefer: 'count=exact',
    range: '0-4',
  })
  if (!response.ok) {
    console.error('Supabase pending advertisement lookup failed with status:', response.status)
    throw new HttpError(502, 'Pending business adverts could not be loaded.')
  }

  const total = response.headers.get('content-range')?.split('/')[1]
  if (!total || total === '*') throw new HttpError(502, 'The pending advert count is unavailable.')

  let adverts
  try {
    adverts = await response.json()
  } catch {
    throw new HttpError(502, 'Pending business adverts could not be loaded.')
  }

  return { count: Number(total), adverts }
}

export async function getAdminDashboard(period = 'month') {
  const now = new Date()
  const periodStart = period === 'week'
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).toISOString()
    : period === 'year'
      ? new Date(now.getFullYear(), 0, 1).toISOString()
      : new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  const [members, workers, pendingBusinessAds, departments, newMembers] = await Promise.all([
    getCount('user_profiles', { role: 'eq.member', status: 'eq.active' }),
    getCount('user_profiles', { role: 'eq.worker', status: 'eq.active' }),
    getPendingBusinessAds(),
    getCount('departments', {}),
    getCount('user_profiles', { role: 'in.(member,worker)', status: 'eq.active', created_at: `gte.${periodStart}` }),
  ])

  return {
    metrics: {
      members,
      workers,
      pendingAds: pendingBusinessAds.count,
      departments,
      newMembers,
    },
    pendingAds: pendingBusinessAds.adverts.map((ad) => ({
      id: ad.id,
      title: ad.business_name,
      category: ad.category,
      description: ad.description,
      submittedAt: ad.submitted_at,
    })),
  }
}

export async function reviewBusinessAd(id, status, adminId) {
  if (!['approved', 'rejected'].includes(status)) {
    throw new HttpError(400, 'Choose approve or reject for this business advert.')
  }

  const response = await supabaseRestRequest('rpc/review_business_submission', {
    method: 'POST',
    body: {
      p_actor_id: adminId,
      p_submission_id: id,
      p_status: status,
    },
  })

  if (response.status === 404) throw new HttpError(409, 'This business advert has already been reviewed.')
  if (!response.ok) {
    console.error('Supabase business advert review failed with status:', response.status)
    throw new HttpError(502, 'The business advert could not be reviewed.')
  }

  return { id, status }
}
