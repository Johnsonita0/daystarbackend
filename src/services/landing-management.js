import { randomUUID } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import { validateLandingContent, validateVisitorPlan, validateVisitorPlanReply } from '../validators/landing.js'
import { validateUuid } from '../validators/admin.js'
import { sendChurchEmail } from './transactional-email.js'
import { getSupabaseConfig, supabaseRestRequest, supabaseStorageRequest } from './supabase.js'

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Landing page data request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

export async function getLandingContent() {
  const response = await supabaseRestRequest('landing_page_content', {
    query: { select: 'content', id: 'eq.home', limit: '1' },
  })
  const rows = await readRows(response, 'Landing page content could not be loaded.')
  return rows[0]?.content ?? null
}

export async function saveLandingContent(body, actorId) {
  const content = validateLandingContent(body)
  const response = await supabaseRestRequest('landing_page_content', {
    method: 'POST',
    query: { on_conflict: 'id' },
    body: {
      id: 'home',
      content,
      updated_by: actorId,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Landing page content could not be saved.')
  if (!rows[0]) throw new HttpError(502, 'The saved landing page content could not be verified.')
  return rows[0].content
}

export async function createLandingMediaUploadUrl(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Choose an image to upload.')
  const { fileName, mimeType, size } = body
  const allowedTypes = new Map([
    ['image/jpeg', '.jpg'],
    ['image/png', '.png'],
    ['image/webp', '.webp'],
  ])
  const extension = allowedTypes.get(mimeType)
  if (!extension || typeof fileName !== 'string' || fileName.length > 255) {
    throw new HttpError(400, 'Choose a JPEG, PNG, or WebP image.')
  }
  if (!Number.isInteger(size) || size < 1 || size > 10 * 1024 * 1024) {
    throw new HttpError(400, 'Landing images must be 10 MB or smaller.')
  }

  const { url, anonKey } = getSupabaseConfig({ requireAnonKey: true })
  const mediaPath = `${randomUUID()}${extension}`
  const response = await supabaseStorageRequest(`/object/upload/sign/landing-media/${mediaPath}`)
  if (!response.ok) {
    console.error('Landing image upload URL request failed with status:', response.status)
    throw new HttpError(502, 'An image upload link could not be created.')
  }
  let signedData
  try {
    signedData = await response.json()
  } catch {
    throw new HttpError(502, 'An image upload link could not be created.')
  }
  if (typeof signedData.url !== 'string') {
    throw new HttpError(502, 'The image upload link was invalid.')
  }
  return {
    uploadUrl: new URL(signedData.url.replace(/^\/+/, ''), `${url}/storage/v1/`).toString(),
    mediaPath,
    mimeType,
    publicApiKey: anonKey,
    publicUrl: `${url}/storage/v1/object/public/landing-media/${mediaPath}`,
  }
}

export async function createVisitorPlan(body) {
  const plan = validateVisitorPlan(body)
  const response = await supabaseRestRequest('visitor_plans', {
    method: 'POST',
    body: plan,
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your visit request could not be submitted.')
  if (!rows[0]) throw new HttpError(502, 'Your visit request could not be confirmed.')
  return { id: rows[0].id, status: rows[0].status }
}

export async function listVisitorPlans() {
  const response = await supabaseRestRequest('visitor_plans', {
    query: {
      select: 'id,display_name,email,phone,preferred_visit_date,message,status,reply_message,replied_at,created_at',
      order: 'created_at.desc',
      limit: '100',
    },
  })
  return readRows(response, 'Visit planner responses could not be loaded.')
}

async function updatePlan(id, filters, body, message) {
  const response = await supabaseRestRequest('visitor_plans', {
    method: 'PATCH',
    query: { id: `eq.${id}`, ...filters },
    body: { ...body, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  return readRows(response, message)
}

export async function replyToVisitorPlan(planId, body, actorId) {
  const id = validateUuid(planId, 'Visit request ID')
  const reply = validateVisitorPlanReply(body)
  const planResponse = await supabaseRestRequest('visitor_plans', {
    query: {
      select: 'id,display_name,email,status,reply_message,replied_by',
      id: `eq.${id}`,
      limit: '1',
    },
  })
  const plans = await readRows(planResponse, 'The visit request could not be loaded.')
  const plan = plans[0]
  if (!plan) throw new HttpError(404, 'That visit request could not be found.')
  if (plan.status !== 'new' && plan.status !== 'replied') {
    throw new HttpError(409, 'This visit request is not available for a reply.')
  }

  const claimed = await updatePlan(
    id,
    { status: `eq.${plan.status}` },
    { status: 'replying', reply_message: reply.message, replied_by: actorId },
    'The visit request could not be claimed for reply.',
  )
  if (!claimed[0]) throw new HttpError(409, 'This visit request changed while being handled. Reload and try again.')

  let delivery
  try {
    delivery = await sendChurchEmail({
      to: plan.email,
      subject: reply.subject,
      preheader: `A message from RCCG Daystar Parish for ${plan.display_name}.`,
      title: 'A message from Daystar Parish',
      paragraphs: [`Hello ${plan.display_name},`, reply.message],
    })
    if (!delivery.sent) {
      throw new HttpError(503, 'Email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL before sending replies.')
    }
  } catch (error) {
    try {
      const reset = await updatePlan(
        id,
        { status: 'eq.replying' },
        { status: plan.status, reply_message: plan.reply_message, replied_by: plan.replied_by },
        'The visit request could not be restored after an email error.',
      )
      if (!reset[0]) console.error('Visit request reply status could not be restored.')
    } catch (resetError) {
      console.error('Visit request reply status recovery failed:', resetError)
    }
    throw error
  }

  const updated = await updatePlan(
    id,
    { status: 'eq.replying' },
    { status: 'replied', replied_at: new Date().toISOString() },
    'The reply was sent, but the visit request status could not be updated.',
  )
  if (!updated[0]) {
    throw new HttpError(502, 'The reply was sent, but the visit request status could not be updated.')
  }
  return { plan: updated[0], emailSent: true }
}

export async function updateVisitorPlanStatus(planId, status) {
  const id = validateUuid(planId, 'Visit request ID')
  if (!['new', 'archived'].includes(status)) {
    throw new HttpError(400, 'Choose new or archived for the visit request.')
  }
  const rows = await updatePlan(
    id,
    { status: 'neq.replying' },
    { status },
    'The visit request could not be updated.',
  )
  if (!rows[0]) throw new HttpError(404, 'That visit request could not be found or is being replied to.')
  return rows[0]
}
