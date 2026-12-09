import assert from 'node:assert/strict'
import test from 'node:test'
import {
  dispatchActivityNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../src/services/notifications.js'

const recipientId = 'c0d8c1d9-4d31-4c61-a0cc-48d3b3d19f90'
const otherRecipientId = 'd111a8ac-f770-4534-b037-96f6c574e570'
const actorId = '98b0e2b2-ec59-45f2-a728-94883a058013'
const notificationId = '7f84731c-46c9-4c54-9f35-74e3523b4854'

function configureSupabase(t, fetchImplementation) {
  const originalEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  t.mock.method(globalThis, 'fetch', fetchImplementation)
  t.after(() => {
    for (const [name, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
}

test('notification list is scoped to the signed-in profile and mapped for the bell', async (t) => {
  let requestedUrl
  configureSupabase(t, async (input) => {
    requestedUrl = new URL(String(input))
    return Response.json([{
      id: notificationId,
      notification_type: 'community_message',
      message: 'New message in Youth from a Daystar member.',
      destination: 'Community',
      created_at: '2026-12-09T10:00:00.000Z',
      read_at: null,
    }])
  })

  assert.deepEqual(await listNotifications(recipientId), [{
    id: notificationId,
    type: 'info',
    message: 'New message in Youth from a Daystar member.',
    destination: 'Community',
    createdAt: '2026-12-09T10:00:00.000Z',
    read: false,
    persistent: true,
  }])
  assert.equal(requestedUrl.searchParams.get('profile_id'), `eq.${recipientId}`)
  assert.equal(requestedUrl.searchParams.get('limit'), '30')
})

test('marking notifications read is restricted to their recipient', async (t) => {
  let requestedUrl
  let requestedOptions
  configureSupabase(t, async (input, options) => {
    requestedUrl = new URL(String(input))
    requestedOptions = options
    return Response.json([{ id: notificationId }])
  })

  assert.deepEqual(await markNotificationRead(recipientId, notificationId), { updated: true })
  assert.equal(requestedOptions.method, 'PATCH')
  assert.equal(requestedUrl.searchParams.get('id'), `eq.${notificationId}`)
  assert.equal(requestedUrl.searchParams.get('profile_id'), `eq.${recipientId}`)
})

test('mark-all updates only unread notifications for the signed-in profile', async (t) => {
  let requestedUrl
  configureSupabase(t, async (input) => {
    requestedUrl = new URL(String(input))
    return Response.json([{ id: notificationId }, { id: otherRecipientId }])
  })

  assert.deepEqual(await markAllNotificationsRead(recipientId), { updated: 2 })
  assert.equal(requestedUrl.searchParams.get('profile_id'), `eq.${recipientId}`)
  assert.equal(requestedUrl.searchParams.get('read_at'), 'is.null')
})

test('activity notifications exclude their actor and deduplicate recipients', async (t) => {
  const originalConfiguration = {
    publicKey: process.env.WEB_PUSH_PUBLIC_KEY,
    privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
    subject: process.env.WEB_PUSH_SUBJECT,
  }
  delete process.env.WEB_PUSH_PUBLIC_KEY
  delete process.env.WEB_PUSH_PRIVATE_KEY
  delete process.env.WEB_PUSH_SUBJECT
  t.after(() => {
    for (const [name, value] of Object.entries({
      WEB_PUSH_PUBLIC_KEY: originalConfiguration.publicKey,
      WEB_PUSH_PRIVATE_KEY: originalConfiguration.privateKey,
      WEB_PUSH_SUBJECT: originalConfiguration.subject,
    })) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  let requestBody
  configureSupabase(t, async (input, options) => {
    assert.match(String(input), /\/rest\/v1\/app_notifications$/)
    requestBody = JSON.parse(options.body)
    return new Response(null, { status: 201 })
  })
  t.mock.method(console, 'warn', () => {})

  assert.deepEqual(await dispatchActivityNotification(
    [recipientId, actorId, recipientId, otherRecipientId],
    {
      actorId,
      type: 'birthday_comment',
      message: 'Someone commented on your birthday post.',
      title: 'New birthday comment',
      body: 'Someone commented on your birthday post.',
      tag: 'birthday-comment-test',
    },
  ), { created: 2, sent: 0 })
  assert.deepEqual(requestBody.map((row) => row.profile_id), [recipientId, otherRecipientId])
  assert.ok(requestBody.every((row) => row.actor_profile_id === actorId))
})
