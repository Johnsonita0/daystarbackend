import { sendNotification, setVapidDetails } from 'web-push'
import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'
import { isAdminRole } from '../utils/roles.js'

const allowedPushHosts = [
  (hostname) => hostname === 'fcm.googleapis.com',
  (hostname) => hostname === 'push.services.mozilla.com'
    || hostname === 'updates.push.services.mozilla.com'
    || hostname.endsWith('.push.services.mozilla.com'),
  (hostname) => hostname === 'web.push.apple.com' || hostname.endsWith('.push.apple.com'),
  (hostname) => hostname.endsWith('.notify.windows.com'),
]

function validatePushEndpoint(value) {
  let endpoint
  try {
    endpoint = new URL(value)
  } catch {
    throw new HttpError(400, 'The device notification endpoint is invalid.')
  }
  if (
    endpoint.protocol !== 'https:'
    || endpoint.port
    || endpoint.username
    || endpoint.password
    || !allowedPushHosts.some((isAllowedHost) => isAllowedHost(endpoint.hostname))
  ) {
    throw new HttpError(400, 'The device notification endpoint is not supported.')
  }
  return endpoint.toString()
}

function getVapidConfiguration() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY
  const subject = process.env.WEB_PUSH_SUBJECT
  const validSubject = typeof subject === 'string'
    && /^(mailto:\S+|https:\/\/\S+)$/.test(subject)
  return publicKey && privateKey && validSubject ? { publicKey, privateKey, subject } : null
}

export function getPushConfiguration() {
  const vapid = getVapidConfiguration()
  return { enabled: Boolean(vapid), publicKey: vapid?.publicKey ?? null }
}

export function validatePushSubscription(subscription) {
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) {
    throw new HttpError(400, 'A valid device notification subscription is required.')
  }

  const endpoint = validatePushEndpoint(subscription.endpoint)

  const p256dh = subscription.keys?.p256dh
  const auth = subscription.keys?.auth
  if (
    typeof p256dh !== 'string'
    || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh)
    || typeof auth !== 'string'
    || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)
  ) {
    throw new HttpError(400, 'The device notification encryption keys are invalid.')
  }

  return { endpoint, p256dh, auth }
}

async function readSubscriptionRows(response) {
  if (!response.ok) {
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (responseError?.code === '42P01') {
      throw new HttpError(503, 'Device notifications are not set up yet. Apply the push notifications database script.')
    }
    console.error('Device notification subscription request failed with status:', response.status)
    throw new HttpError(502, 'Device notification settings could not be saved.')
  }
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, 'Device notification settings could not be saved.')
  }
}

export async function savePushSubscription(profileId, subscription) {
  const vapid = getVapidConfiguration()
  if (!vapid) throw new HttpError(503, 'Device notifications are not configured on this server yet.')
  const validated = validatePushSubscription(subscription)
  const response = await supabaseRestRequest('web_push_subscriptions', {
    method: 'POST',
    query: { on_conflict: 'endpoint' },
    body: {
      profile_id: profileId,
      endpoint: validated.endpoint,
      p256dh: validated.p256dh,
      auth: validated.auth,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readSubscriptionRows(response)
  if (!rows[0]) throw new HttpError(502, 'The device notification subscription could not be saved.')
  return { enabled: true }
}

export async function removePushSubscription(profileId, endpointValue) {
  const endpoint = validatePushEndpoint(endpointValue)
  const response = await supabaseRestRequest('web_push_subscriptions', {
    method: 'DELETE',
    query: { profile_id: `eq.${profileId}`, endpoint: `eq.${endpoint}` },
    prefer: 'return=representation',
  })
  await readSubscriptionRows(response)
  return { removed: true }
}

async function removeExpiredSubscription(endpoint) {
  const response = await supabaseRestRequest('web_push_subscriptions', {
    method: 'DELETE',
    query: { endpoint: `eq.${endpoint}` },
    prefer: 'return=minimal',
  })
  if (!response.ok) {
    console.error('Expired device notification subscription could not be removed:', response.status)
  }
}

export async function sendPushNotification(profileIds, notification) {
  const vapid = getVapidConfiguration()
  if (!vapid) {
    console.warn('Device notification delivery skipped: WEB_PUSH VAPID settings are not configured.')
    return { sent: 0 }
  }

  const ids = [...new Set((profileIds || []).filter((id) =>
    typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id),
  ))]
  if (!ids.length) return { sent: 0 }

  const response = await supabaseRestRequest('web_push_subscriptions', {
    query: {
      select: 'profile_id,endpoint,p256dh,auth,profile:user_profiles!web_push_subscriptions_profile_id_fkey(role)',
      profile_id: `in.(${ids.join(',')})`,
      limit: '1000',
    },
  })
  const subscriptions = await readSubscriptionRows(response)
  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey)

  let sent = 0
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, JSON.stringify({
        ...notification,
        url: isAdminRole(subscription.profile?.role)
          ? '/admin/'
          : subscription.profile?.role === 'worker'
            ? '/app/workers/'
            : '/app/',
      }), { TTL: 60 * 60 })
      sent += 1
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await removeExpiredSubscription(subscription.endpoint)
        return
      }
      console.error('Device notification delivery failed:', {
        statusCode: error.statusCode,
        message: error.message,
      })
    }
  }))
  return { sent }
}

export async function sendPushNotificationToAll(notification) {
  if (!getVapidConfiguration()) {
    console.warn('Device notification delivery skipped: WEB_PUSH VAPID settings are not configured.')
    return { sent: 0 }
  }

  const response = await supabaseRestRequest('web_push_subscriptions', {
    query: { select: 'profile_id', limit: '1000' },
  })
  const rows = await readSubscriptionRows(response)
  return sendPushNotification(rows.map((row) => row.profile_id), notification)
}

export async function dispatchPushNotification(profileIds, notification) {
  try {
    return await sendPushNotification(profileIds, notification)
  } catch (error) {
    console.error('Device notification could not be dispatched:', error)
    return { sent: 0 }
  }
}

export async function dispatchPushNotificationToAll(notification) {
  try {
    return await sendPushNotificationToAll(notification)
  } catch (error) {
    console.error('Device notification could not be dispatched to subscribers:', error)
    return { sent: 0 }
  }
}
