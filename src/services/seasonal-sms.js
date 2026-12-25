import { HttpError } from '../utils/http.js'
import { getBulkSmsPreview } from './bulk-sms-campaign.js'
import { getBulkSmsNigeriaStatus, normalizeBulkSmsNigeriaPhone, sendBulkSmsNigeriaBatch } from './bulk-sms-nigeria.js'
import { supabaseRestRequest } from './supabase.js'

const seasonalMessages = {
  christmas: 'Merry Christmas from RCCG Daystar! May your day be filled with joy, peace, and God\'s blessings.',
  newYear: 'Happy New Year from RCCG Daystar! May {{year}} bring you joy, peace, and God\'s blessings.',
}

function getLagosDateParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]))
}

export function getSeasonalSmsCampaign(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date)
  if (month === '12' && day === '25') {
    return { id: `christmas-${year}`, message: seasonalMessages.christmas }
  }
  if (month === '01' && day === '01') {
    return {
      id: `new-year-${year}`,
      message: seasonalMessages.newYear.replace('{{year}}', year),
    }
  }
  return null
}

async function claimSeasonalSms(campaignId) {
  const response = await supabaseRestRequest('rpc/claim_seasonal_sms', {
    method: 'POST',
    body: { p_campaign_id: campaignId },
  })
  if (!response.ok) {
    console.error('Seasonal SMS campaign claim failed with status:', response.status)
    throw new HttpError(503, 'Seasonal SMS scheduling is not ready. Apply the seasonal SMS database migration.')
  }
  try {
    return await response.json() === true
  } catch {
    throw new HttpError(502, 'The seasonal SMS campaign claim returned an invalid response.')
  }
}

async function updateSeasonalSmsLog(campaignId, result) {
  const response = await supabaseRestRequest('seasonal_sms_log', {
    method: 'PATCH',
    query: { campaign_id: `eq.${campaignId}`, status: 'eq.sending' },
    body: result,
    prefer: 'return=minimal',
  })
  if (!response.ok) {
    console.error('Seasonal SMS campaign log update failed with status:', response.status)
    throw new HttpError(502, 'The seasonal SMS delivery result could not be recorded.')
  }
}

export async function sendSeasonalSms(date = new Date()) {
  const campaign = getSeasonalSmsCampaign(date)
  if (!campaign) return { status: 'not_scheduled', sent: 0 }

  const provider = getBulkSmsNigeriaStatus()
  if (!provider.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${provider.missing.join(', ')} in the backend environment.`)
  }

  if (!await claimSeasonalSms(campaign.id)) {
    return { status: 'already_sent_or_in_progress', campaignId: campaign.id, sent: 0 }
  }

  let providerAttempted = false
  try {
    const audience = await getBulkSmsPreview()
    if (audience.recipientCount < 1) {
      await updateSeasonalSmsLog(campaign.id, {
        status: 'failed',
        error_code: 'no_recipients',
      })
      return { status: 'no_recipients', campaignId: campaign.id, sent: 0 }
    }

    const phones = audience.recipients.map(({ phone }) => normalizeBulkSmsNigeriaPhone(phone))
    providerAttempted = true
    const result = await sendBulkSmsNigeriaBatch(phones, campaign.message)
    await updateSeasonalSmsLog(campaign.id, {
      status: 'sent',
      provider_message_id: result.messageId,
      sent_at: new Date().toISOString(),
      error_code: null,
    })
    return {
      status: result.status,
      campaignId: campaign.id,
      attemptedRecipientCount: phones.length,
      acceptedRecipientCount: result.recipientCount,
    }
  } catch (error) {
    if (!providerAttempted) {
      await updateSeasonalSmsLog(campaign.id, {
        status: 'failed',
        error_code: `sms_${error.statusCode || 'campaign_error'}`,
      })
    }
    throw error
  }
}
