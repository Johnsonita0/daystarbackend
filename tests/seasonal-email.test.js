import assert from 'node:assert/strict'
import test from 'node:test'
import { getSeasonalEmailPreview, sendSeasonalEmail } from '../src/services/seasonal-email.js'

async function withSeasonalEmailEnvironment(run) {
  const values = {
    RESEND_API_KEY: 'test-resend-key',
    RESEND_FROM_EMAIL: 'RCCG Daystar <hello@example.com>',
    SUPABASE_URL: 'https://supabase.example',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
  }
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]))
  Object.assign(process.env, values)
  try {
    await run()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('seasonal email preview counts valid unique addresses without exposing them', async (t) => {
  await withSeasonalEmailEnvironment(async () => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.pathname, '/rest/v1/user_profiles')
      return Response.json([
        { id: 'one', email: 'member@example.com', sms_opt_in: false },
        { id: 'two', email: 'MEMBER@example.com', sms_opt_in: true },
        { id: 'three', email: 'not-an-email' },
        { id: 'four', email: null },
        { id: 'five', email: 'worker@example.com', sms_opt_in: false },
      ])
    })

    const preview = await getSeasonalEmailPreview(new Date('2026-12-24T23:00:00.000Z'))
    assert.deepEqual(preview, {
      campaignId: 'christmas-2026',
      campaignTitle: 'Christmas email',
      emailConfigured: true,
      profileCount: 5,
      recipientCount: 2,
      missingEmailCount: 1,
      invalidEmailCount: 1,
      duplicateEmailCount: 1,
    })
    assert.equal('recipients' in preview, false)
  })
})

test('seasonal email sends once to all unique valid addresses, regardless of SMS preferences', async (t) => {
  await withSeasonalEmailEnvironment(async () => {
    let claims = 0
    let providerCalls = 0
    let providerMessages
    let logUpdate
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
      const requestUrl = new URL(url)
      if (requestUrl.hostname === 'supabase.example') {
        if (requestUrl.pathname.endsWith('/rpc/claim_seasonal_email')) {
          claims += 1
          return Response.json(claims === 1)
        }
        if (requestUrl.pathname.endsWith('/user_profiles')) {
          return Response.json([
            { id: 'one', email: 'member@example.com', sms_opt_in: false },
            { id: 'two', email: 'MEMBER@example.com', sms_opt_in: true },
            { id: 'three', email: 'not-an-email' },
            { id: 'four', email: null },
            { id: 'five', email: 'worker@example.com', sms_opt_in: false },
          ])
        }
        if (requestUrl.pathname.endsWith('/seasonal_email_log')) {
          logUpdate = JSON.parse(options.body)
          return new Response(null, { status: 204 })
        }
        throw new Error(`Unexpected Supabase request: ${requestUrl.pathname}`)
      }

      providerCalls += 1
      assert.equal(requestUrl.pathname, '/emails/batch')
      providerMessages = JSON.parse(options.body)
      return Response.json({ data: providerMessages.map((_message, index) => ({ id: `seasonal-${index}` })) })
    })

    const date = new Date('2026-12-24T23:00:00.000Z')
    assert.deepEqual(await sendSeasonalEmail({ expectedRecipientCount: 2, date }), {
      status: 'sent',
      campaignId: 'christmas-2026',
      attemptedRecipientCount: 2,
      acceptedRecipientCount: 2,
    })
    assert.deepEqual(await sendSeasonalEmail({ expectedRecipientCount: 2, date }), {
      status: 'already_sent_or_in_progress',
      campaignId: 'christmas-2026',
      sent: 0,
    })
    assert.deepEqual(providerMessages.map(({ to }) => to), [
      ['member@example.com'],
      ['worker@example.com'],
    ])
    assert.equal(providerMessages[0].subject, 'Merry Christmas from RCCG Daystar')
    assert.match(providerMessages[0].html, /background:#facc15/)
    assert.equal(logUpdate.status, 'sent')
    assert.equal(logUpdate.sent_count, 2)
    assert.ok(Date.parse(logUpdate.sent_at))
    assert.equal(logUpdate.error_code, null)
    assert.equal(providerCalls, 1)
  })
})
