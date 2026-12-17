import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'
import { dispatchPushNotification } from './push-notifications.js'

const notificationFields = 'id,notification_type,message,destination,created_at,read_at'

async function readNotificationRows(response, message) {
  if (!response.ok) {
    console.error('Notification request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid notification response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

function mapNotification(row) {
  return {
    id: row.id,
    type: 'info',
    message: row.message,
    destination: row.destination,
    createdAt: row.created_at,
    read: Boolean(row.read_at),
    persistent: true,
  }
}

export async function listNotifications(profileId) {
  const response = await supabaseRestRequest('app_notifications', {
    query: {
      select: notificationFields,
      profile_id: `eq.${profileId}`,
      order: 'created_at.desc',
      limit: '30',
    },
  })
  return (await readNotificationRows(response, 'Your notifications could not be loaded.'))
    .map(mapNotification)
}

export async function markNotificationRead(profileId, notificationId) {
  const response = await supabaseRestRequest('app_notifications', {
    method: 'PATCH',
    query: {
      id: `eq.${notificationId}`,
      profile_id: `eq.${profileId}`,
    },
    body: { read_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readNotificationRows(response, 'The notification could not be updated.')
  if (!rows.length) throw new HttpError(404, 'That notification could not be found.')
  return { updated: true }
}

export async function markAllNotificationsRead(profileId) {
  const response = await supabaseRestRequest('app_notifications', {
    method: 'PATCH',
    query: {
      profile_id: `eq.${profileId}`,
      read_at: 'is.null',
    },
    body: { read_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readNotificationRows(response, 'Your notifications could not be updated.')
  return { updated: rows.length }
}

export async function dispatchActivityNotification(profileIds, {
  actorId,
  type,
  message,
  title,
  body,
  tag,
  destination = 'Community',
}) {
  const recipients = [...new Set((profileIds || []).filter((profileId) =>
    typeof profileId === 'string'
    && profileId !== actorId
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId),
  ))]
  if (!recipients.length) return { created: 0, sent: 0 }

  let created = 0
  try {
    const response = await supabaseRestRequest('app_notifications', {
      method: 'POST',
      body: recipients.map((profileId) => ({
        profile_id: profileId,
        actor_profile_id: actorId,
        notification_type: type,
        message,
        destination,
      })),
      prefer: 'return=minimal',
    })
    if (!response.ok) {
      console.error('In-app notifications could not be saved:', response.status)
    } else {
      created = recipients.length
    }
  } catch (error) {
    console.error('In-app notifications could not be saved:', error)
  }

  const pushResult = await dispatchPushNotification(recipients, {
    title,
    body,
    url: '/app/',
    tag,
  })
  return { created, sent: pushResult.sent }
}
