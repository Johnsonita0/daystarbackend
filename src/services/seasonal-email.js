import { HttpError } from '../utils/http.js'
import { sendChurchEmailBatch } from './transactional-email.js'
import { getSeasonalSmsCampaign } from './seasonal-sms.js'
import { supabaseRestRequest } from './supabase.js'

const pageSize = 1000
const emailPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

async function readProfileRows(response) {
  if (!response.ok) {
    console.error('Seasonal email recipient lookup failed with status:', response.status)
    throw new HttpError(502, 'The seasonal email audience could not be loaded.')
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid email audience')
    return rows
  } catch {
    throw new HttpError(502, 'The seasonal email audience returned an invalid response.')
  }
}

async function listProfiles() {
  const profiles = []
  for (let start = 0; ; start += pageSize) {
    const response = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,email',
        order: 'id.asc',
      },
      range: `${start}-${start + pageSize - 1}`,
    })
    const rows = await readProfileRows(response)
    profiles.push(...rows)
    if (rows.length < pageSize) return profiles
  }
}

function getEmailAudience(profiles) {
  const addresses = new Set()
  let missingEmailCount = 0
  let invalidEmailCount = 0
  let duplicateEmailCount = 0

  for (const profile of profiles) {
    if (typeof profile.email !== 'string' || !profile.email.trim()) {
      missingEmailCount += 1
      continue
    }
    const email = profile.email.trim().toLowerCase()
    if (!emailPattern.test(email)) {
      invalidEmailCount += 1
      continue
    }
    if (addresses.has(email)) {
      duplicateEmailCount += 1
      continue
    }
    addresses.add(email)
  }

  return {
    recipients: [...addresses],
    missingEmailCount,
    invalidEmailCount,
    duplicateEmailCount,
  }
}

function getEmailCopy(campaign) {
  const isChristmas = campaign.id.startsWith('christmas-')
  return {
    subject: isChristmas
      ? 'Merry Christmas from RCCG Daystar'
      : 'Happy New Year from RCCG Daystar',
    preheader: isChristmas
      ? 'A Christmas greeting from your church family.'
      : 'A New Year greeting from your church family.',
    title: isChristmas ? 'Merry Christmas!' : 'Happy New Year!',
    paragraphs: [campaign.message],
  }
}

export async function getSeasonalEmailPreview(date = new Date()) {
  const campaign = getSeasonalSmsCampaign(date)
  if (!campaign) {
    return {
      campaignId: null,
      campaignTitle: null,
      emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL?.trim()),
      profileCount: 0,
      recipientCount: 0,
      missingEmailCount: 0,
      invalidEmailCount: 0,
      duplicateEmailCount: 0,
    }
  }

  const profiles = await listProfiles()
  const audience = getEmailAudience(profiles)
  return {
    campaignId: campaign.id,
    campaignTitle: campaign.id.startsWith('christmas-') ? 'Christmas email' : 'New Year email',
    emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL?.trim()),
    profileCount: profiles.length,
    recipientCount: audience.recipients.length,
    missingEmailCount: audience.missingEmailCount,
    invalidEmailCount: audience.invalidEmailCount,
    duplicateEmailCount: audience.duplicateEmailCount,
  }
}

async function claimSeasonalEmail(campaignId) {
  const response = await supabaseRestRequest('rpc/claim_seasonal_email', {
    method: 'POST',
    body: { p_campaign_id: campaignId },
  })
  if (!response.ok) {
    console.error('Seasonal email campaign claim failed with status:', response.status)
    throw new HttpError(503, 'Seasonal email scheduling is not ready. Apply the seasonal SMS database migration again.')
  }
  try {
    return await response.json() === true
  } catch {
    throw new HttpError(502, 'The seasonal email campaign claim returned an invalid response.')
  }
}

async function updateSeasonalEmailLog(campaignId, result) {
  const response = await supabaseRestRequest('seasonal_email_log', {
    method: 'PATCH',
    query: { campaign_id: `eq.${campaignId}`, status: 'eq.sending' },
    body: result,
    prefer: 'return=minimal',
  })
  if (!response.ok) {
    console.error('Seasonal email campaign log update failed with status:', response.status)
    throw new HttpError(502, 'The seasonal email delivery result could not be recorded.')
  }
}

export async function sendSeasonalEmail({ expectedRecipientCount, date = new Date() } = {}) {
  const campaign = getSeasonalSmsCampaign(date)
  if (!campaign) throw new HttpError(409, 'There is no seasonal email campaign scheduled for today.')
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL?.trim()) {
    throw new HttpError(503, 'Email sending is unavailable. Configure RESEND_API_KEY and RESEND_FROM_EMAIL.')
  }

  const profiles = await listProfiles()
  const audience = getEmailAudience(profiles)
  if (audience.recipients.length < 1) {
    throw new HttpError(409, 'There are no valid email addresses in the seasonal email audience.')
  }
  if (
    expectedRecipientCount !== undefined
    && (!Number.isInteger(expectedRecipientCount) || expectedRecipientCount < 1)
  ) {
    throw new HttpError(400, 'Refresh the email recipient count before sending.')
  }
  if (
    expectedRecipientCount !== undefined
    && audience.recipients.length !== expectedRecipientCount
  ) {
    throw new HttpError(409, 'The seasonal email recipient count changed. Refresh the count and confirm again.')
  }
  if (!await claimSeasonalEmail(campaign.id)) {
    return { status: 'already_sent_or_in_progress', campaignId: campaign.id, sent: 0 }
  }

  const result = await sendChurchEmailBatch({
    recipients: audience.recipients,
    ...getEmailCopy(campaign),
    christmasLights: campaign.id.startsWith('christmas-'),
    idempotencyKey: `rccgdaystar-${campaign.id}-email`,
  })
  await updateSeasonalEmailLog(campaign.id, {
    status: 'sent',
    sent_count: result.sentCount,
    sent_at: new Date().toISOString(),
    error_code: null,
  })
  return {
    status: 'sent',
    campaignId: campaign.id,
    attemptedRecipientCount: audience.recipients.length,
    acceptedRecipientCount: result.sentCount,
  }
}
