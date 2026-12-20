import { randomUUID } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'

async function readRows(response, message) {
  if (!response.ok) {
    let errorBody = null
    try { errorBody = await response.clone().json() } catch {}
    if (errorBody?.code === '42P01') {
      throw new HttpError(503, 'Member activity tracking is not set up yet. Apply member_activity_sessions.sql.')
    }
    throw new HttpError(502, message)
  }
  const text = await response.text()
  if (!text.trim()) return []
  const rows = JSON.parse(text)
  if (!Array.isArray(rows)) throw new HttpError(502, message)
  return rows
}

function cleanText(value, max = 300) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function parseLocation(body) {
  const latitude = Number(body?.location?.latitude)
  const longitude = Number(body?.location?.longitude)
  const location = {
    label: cleanText(body?.location?.label, 300),
    city: cleanText(body?.location?.city, 150),
    country: cleanText(body?.location?.country, 150),
  }
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    location.latitude = latitude
    location.longitude = longitude
  }
  return location
}

function clientIp(request) {
  const forwarded = request.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim().slice(0, 80)
  return cleanText(request.headers['x-real-ip'], 80)
}

function locationHeaders(request) {
  const location = {}
  const city = cleanText(request.headers['x-vercel-ip-city'] || request.headers['cf-ipcity'] || request.headers['x-city'], 150)
  const country = cleanText(request.headers['x-vercel-ip-country'] || request.headers['cf-ipcountry'] || request.headers['x-country'], 150)
  if (city) location.city = city
  if (country) location.country = country
  return location
}

function parseDevice(userAgent) {
  const ua = String(userAgent || '')
  let deviceType = 'Desktop'
  if (/mobile|iphone|android/i.test(ua) && !/ipad|tablet/i.test(ua)) deviceType = 'Mobile'
  else if (/ipad|tablet/i.test(ua)) deviceType = 'Tablet'

  let browser = 'Unknown'
  if (/edg\//i.test(ua)) browser = 'Edge'
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera'
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome'
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari'
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox'

  let operatingSystem = 'Unknown'
  if (/android/i.test(ua)) operatingSystem = 'Android'
  else if (/iphone|ipad|ipod/i.test(ua)) operatingSystem = 'iOS'
  else if (/windows/i.test(ua)) operatingSystem = 'Windows'
  else if (/mac os/i.test(ua)) operatingSystem = 'macOS'
  else if (/linux/i.test(ua)) operatingSystem = 'Linux'

  return { deviceType, browser, operatingSystem }
}

export async function startMemberActivitySession(profileId, body, request) {
  const now = new Date().toISOString()
  const id = randomUUID()
  const userAgent = cleanText(request.headers['user-agent'] || body?.userAgent, 1000)
  const device = parseDevice(userAgent)
  const location = { ...locationHeaders(request), ...parseLocation(body) }
  const page = cleanText(body?.page || windowLocationPath(body), 300)
  const response = await supabaseRestRequest('member_activity_sessions', {
    method: 'POST',
    headers: { prefer: 'return=representation' },
    body: [{
      id,
      profile_id: profileId,
      started_at: now,
      last_seen_at: now,
      duration_seconds: 0,
      current_page: page,
      visited_pages: page ? [{ page, entered_at: now, seconds: 0 }] : [],
      location,
      ip_address: clientIp(request),
      user_agent: userAgent,
      device_type: device.deviceType,
      browser: device.browser,
      operating_system: device.operatingSystem,
      end_reason: 'active',
    }],
  })
  const rows = await readRows(response, 'The activity session could not be started.')
  return rows[0] || { id }
}

function windowLocationPath(body) {
  return cleanText(body?.pathname, 300)
}

export async function heartbeatMemberActivitySession(profileId, body) {
  const sessionId = cleanText(body?.sessionId, 36)
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new HttpError(400, 'A valid activity session ID is required.')

  const lookup = await supabaseRestRequest('member_activity_sessions', {
    query: { select: 'id,profile_id,duration_seconds,visited_pages,location', id: `eq.${sessionId}`, profile_id: `eq.${profileId}`, limit: '1' },
  })
  const rows = await readRows(lookup, 'The activity session could not be loaded.')
  if (!rows[0]) throw new HttpError(404, 'That activity session could not be found.')

  const now = new Date().toISOString()
  const delta = Math.max(0, Math.min(3600, Number(body?.durationSeconds) || 0))
  const duration = Math.min(2147483647, (Number(rows[0].duration_seconds) || 0) + Math.round(delta))
  const page = cleanText(body?.page, 300)
  const visited = Array.isArray(rows[0].visited_pages) ? [...rows[0].visited_pages] : []
  if (page) {
    const existing = visited.find((item) => item.page === page)
    if (existing) existing.seconds = (Number(existing.seconds) || 0) + Math.round(delta)
    else visited.push({ page, entered_at: now, seconds: Math.round(delta) })
  }
  const response = await supabaseRestRequest('member_activity_sessions', {
    method: 'PATCH',
    query: { id: `eq.${sessionId}`, profile_id: `eq.${profileId}` },
    headers: { prefer: 'return=representation' },
    body: {
      ended_at: body?.ended === true ? now : null,
      last_seen_at: now,
      duration_seconds: duration,
      current_page: page || rows[0].current_page,
      visited_pages: visited,
      location: Object.keys(parseLocation(body)).length ? { ...rows[0].location, ...parseLocation(body) } : rows[0].location,
      end_reason: body?.ended === true ? cleanText(body?.reason || 'logoff', 40) : 'active',
      updated_at: now,
    },
  })
  const updated = await readRows(response, 'The activity session could not be updated.')
  return updated[0] || { id: sessionId }
}
