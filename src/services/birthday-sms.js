import { HttpError } from '../utils/http.js'
import { getBirthdayEmailDate } from './birthday-email.js'
import { getBulkSmsNigeriaStatus, sendBulkSmsNigeria } from './bulk-sms-nigeria.js'
import { supabaseRestRequest } from './supabase.js'

const defaultTemplate = 'Happy birthday {{name}}! Daystar Parish celebrates you today. May your year ahead be filled with joy and blessings.'
const pageSize = 1000

async function readRows(response, message) {
  if (!response.ok) {
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (responseError?.code === '42703' && String(responseError.message).includes('sms_opt_in')) {
      throw new HttpError(503, 'SMS preferences are not available yet. Apply the birthday SMS database migration.')
    }
    if (responseError?.code === '42P01') {
      throw new HttpError(503, 'Birthday SMS is not set up yet. Apply the birthday SMS database migration.')
    }
    console.error('Birthday SMS database request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid SMS response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

function mapSettings(row) {
  const smsProvider = getBulkSmsNigeriaStatus()
  return {
    enabled: row?.enabled === true,
    messageTemplate: row?.message_template || defaultTemplate,
    smsConfigured: smsProvider.configured,
    missingConfig: smsProvider.missing,
  }
}

async function getSettingsRow() {
  const response = await supabaseRestRequest('birthday_sms_settings', {
    query: { select: 'enabled,message_template', id: 'eq.true', limit: '1' },
  })
  return (await readRows(response, 'Birthday SMS settings could not be loaded.'))[0] || null
}

export async function getBirthdaySmsSettings() {
  return mapSettings(await getSettingsRow())
}

export async function saveBirthdaySmsSettings(body, adminId) {
  if (typeof body?.enabled !== 'boolean') {
    throw new HttpError(400, 'Choose whether automatic birthday SMS is enabled.')
  }
  const messageTemplate = typeof body.messageTemplate === 'string' ? body.messageTemplate.trim() : ''
  if (
    messageTemplate.length < 10
    || messageTemplate.length > 480
    || !messageTemplate.includes('{{name}}')
  ) {
    throw new HttpError(400, 'The SMS message must be 10 to 480 characters and include {{name}}.')
  }
  const smsProvider = getBulkSmsNigeriaStatus()
  if (body.enabled && !smsProvider.configured) {
    throw new HttpError(503, `Automatic SMS cannot be enabled until ${smsProvider.missing.join(', ')} is configured in the backend environment.`)
  }
  const response = await supabaseRestRequest('birthday_sms_settings', {
    method: 'POST',
    query: { on_conflict: 'id' },
    body: {
      id: true,
      enabled: body.enabled,
      message_template: messageTemplate,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Birthday SMS settings could not be saved.')
  return mapSettings(rows[0])
}

export async function getOwnSmsPreference(profileId) {
  const response = await supabaseRestRequest('user_profiles', {
    query: { select: 'sms_opt_in', id: `eq.${profileId}`, limit: '1' },
  })
  const rows = await readRows(response, 'Your SMS preference could not be loaded.')
  if (!rows[0]) throw new HttpError(404, 'Your profile could not be found.')
  return { smsOptIn: rows[0].sms_opt_in === true }
}

export async function updateOwnSmsPreference(body, profileId) {
  if (typeof body?.smsOptIn !== 'boolean') {
    throw new HttpError(400, 'Choose whether you want to receive parish SMS messages.')
  }
  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: { sms_opt_in: body.smsOptIn, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your SMS preference could not be saved.')
  if (!rows[0]) throw new HttpError(404, 'Your profile could not be found.')
  return { smsOptIn: rows[0].sms_opt_in === true }
}

function renderBirthdayMessage(template, displayName) {
  let cleanName = String(displayName || '').trim()
  cleanName = cleanName.replace(/^E{2,}/i, 'E')
  cleanName = cleanName.replace(/(worker|member)$/i, '').trim()
  const firstName = cleanName.split(/\s+/)[0] || 'friend'
  return template.replaceAll('{{name}}', firstName)
}

async function loadBirthdaySmsProfile(profileId) {
  const response = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,display_name,phone,birth_date,role,status,sms_opt_in',
      id: `eq.${profileId}`,
      limit: '1',
    },
  })
  const profile = (await readRows(response, 'The birthday recipient could not be loaded.'))[0]
  if (!profile) throw new HttpError(404, 'The birthday recipient could not be found.')
  if (!['member', 'worker'].includes(profile.role) || profile.status !== 'active') {
    throw new HttpError(409, 'Birthday SMS can only be sent to active members and workers.')
  }
  if (!profile.birth_date) throw new HttpError(409, 'Add a birthday before sending a birthday SMS.')
  if (!profile.phone) throw new HttpError(409, 'This account has no mobile number on file.')
  if (profile.sms_opt_in !== true) throw new HttpError(409, 'This account has not opted in to parish SMS messages.')
  return profile
}

async function claimBirthdaySms(profileId, year) {
  const response = await supabaseRestRequest('rpc/claim_birthday_sms', {
    method: 'POST',
    body: { p_profile_id: profileId, p_birthday_year: year },
  })
  if (!response.ok) {
    console.error('Birthday SMS claim failed with status:', response.status)
    throw new HttpError(502, 'The birthday SMS could not be prepared.')
  }
  try {
    return await response.json() === true
  } catch {
    throw new HttpError(502, 'The birthday SMS claim returned an invalid response.')
  }
}

async function updateBirthdaySmsLog(profileId, year, result) {
  const response = await supabaseRestRequest('birthday_sms_log', {
    method: 'PATCH',
    query: {
      profile_id: `eq.${profileId}`,
      birthday_year: `eq.${year}`,
      status: 'eq.sending',
    },
    body: result,
    prefer: 'return=minimal',
  })
  if (!response.ok) {
    console.error('Birthday SMS delivery log update failed with status:', response.status)
    throw new HttpError(502, 'The SMS result could not be recorded.')
  }
}

async function deliverBirthdaySms(profile, template, year) {
  const claimed = await claimBirthdaySms(profile.id, year)
  if (!claimed) throw new HttpError(409, 'A birthday SMS has already been sent or is being sent to this account this year.')
  let providerAccepted = false
  try {
    const result = await sendBulkSmsNigeria(profile.phone, renderBirthdayMessage(template, profile.display_name))
    providerAccepted = true
    await updateBirthdaySmsLog(profile.id, year, {
      status: 'sent',
      provider_message_id: result.messageId,
      sent_at: new Date().toISOString(),
      error_code: null,
    })
    return result
  } catch (error) {
    if (!providerAccepted) {
      try {
        await updateBirthdaySmsLog(profile.id, year, {
          status: 'failed',
          error_code: `sms_${error.statusCode || 'provider_error'}`,
        })
      } catch (logError) {
        console.error('Birthday SMS failure could not be recorded for profile:', profile.id, logError)
      }
    }
    throw error
  }
}

export async function sendAdminBirthdaySms(profileId) {
  const config = getBulkSmsNigeriaStatus()
  if (!config.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${config.missing.join(', ')} in the backend environment.`)
  }
  const [profile, settings] = await Promise.all([
    loadBirthdaySmsProfile(profileId),
    getSettingsRow(),
  ])
  const year = Number(getBirthdayEmailDate().slice(0, 4))
  const result = await deliverBirthdaySms(profile, settings?.message_template || defaultTemplate, year)
  return { status: result.status }
}

function isBirthdayToday(birthDate, today) {
  return birthDate?.slice(5) === today.slice(5)
    || (today.slice(5) === '03-01'
      && birthDate?.slice(5) === '02-29'
      && new Date(`${today.slice(0, 4)}-02-29T00:00:00.000Z`).getUTCDate() !== 29)
}

async function listTodaySmsRecipients() {
  const profiles = []
  for (let start = 0; ; start += pageSize) {
    const response = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,display_name,phone,birth_date,role,status,sms_opt_in',
        role: 'in.(member,worker)',
        status: 'eq.active',
        sms_opt_in: 'eq.true',
        birth_date: 'not.is.null',
        order: 'id.asc',
      },
      range: `${start}-${start + pageSize - 1}`,
    })
    const rows = await readRows(response, 'Birthday SMS recipients could not be loaded.')
    profiles.push(...rows)
    if (rows.length < pageSize) return profiles
  }
}

export async function sendTodayBirthdaySms(date = new Date()) {
  const settings = await getSettingsRow()
  if (settings?.enabled === false) return { enabled: false, sent: 0, failed: 0, skipped: 0 }
  const template = settings?.message_template || defaultTemplate

  const smsProvider = getBulkSmsNigeriaStatus()
  if (!smsProvider.configured) {
    throw new HttpError(503, `Automatic birthday SMS is enabled but ${smsProvider.missing.join(', ')} is not configured.`)
  }

  const today = getBirthdayEmailDate(date)
  const year = Number(today.slice(0, 4))
  const profiles = await listTodaySmsRecipients()
  const celebrants = profiles.filter((profile) => isBirthdayToday(profile.birth_date, today))
  let sent = 0
  let failed = 0
  let skipped = 0
  for (const profile of celebrants) {
    if (!profile.phone) {
      skipped += 1
      continue
    }
    try {
      await deliverBirthdaySms(profile, template, year)
      sent += 1
    } catch (error) {
      if (error.statusCode === 409) skipped += 1
      else failed += 1
    }
  }
  return { enabled: true, sent, failed, skipped }
}
