import assert from 'node:assert/strict'
import test from 'node:test'
import { getSeasonalSmsCampaign, sendSeasonalSms } from '../src/services/seasonal-sms.js'

async function withSeasonalSmsEnvironment(run) {
  const values = {
    BULKSMSNIGERIA_API_TOKEN: 'test-secret',
    BULKSMSNIGERIA_SENDER_ID: 'rccgdaystar',
    BULKSMSNIGERIA_SANDBOX: 'false',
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

test('seasonal SMS campaigns are scheduled at midnight WAT each year', () => {
  assert.deepEqual(getSeasonalSmsCampaign(new Date('2026-12-24T23:00:00.000Z')), {
    id: 'christmas-2026',
    message: 'Merry Christmas from RCCG Daystar! May your day be filled with joy, peace, and God\'s blessings.',
  })
  assert.deepEqual(getSeasonalSmsCampaign(new Date('2026-12-31T23:00:00.000Z')), {
    id: 'new-year-2027',
    message: 'Happy New Year from RCCG Daystar! May 2027 bring you joy, peace, and God\'s blessings.',
  })
  assert.equal(getSeasonalSmsCampaign(new Date('2026-12-24T00:00:00.000Z')), null)
})

test('seasonal SMS includes all profiles and cannot send the same campaign twice', async (t) => {
  await withSeasonalSmsEnvironment(async () => {
    let claims = 0
    let providerCalls = 0
    let providerRequest
    let logUpdate
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
      const requestUrl = new URL(url)
      if (requestUrl.hostname === 'supabase.example') {
        if (requestUrl.pathname.endsWith('/rpc/claim_seasonal_sms')) {
          claims += 1
          return Response.json(claims === 1)
        }
        if (requestUrl.pathname.endsWith('/user_profiles')) {
          return Response.json([
            { id: 'one', display_name: 'Member One', phone: '08012345678', role: 'member', status: 'active', sms_opt_in: true },
            { id: 'two', display_name: 'Member Two', phone: '08098765432', role: 'worker', status: 'active', sms_opt_in: null },
            { id: 'three', display_name: 'Member Three', phone: '08011111111', role: 'member', status: 'active', sms_opt_in: false },
          ])
        }
        if (requestUrl.pathname.endsWith('/seasonal_sms_log')) {
          logUpdate = JSON.parse(options.body)
          return new Response(null, { status: 204 })
        }
        throw new Error(`Unexpected Supabase request: ${requestUrl.pathname}`)
      }

      providerCalls += 1
      providerRequest = JSON.parse(options.body)
      return Response.json({
        status: 'success',
        data: { message_id: 'seasonal-campaign', recipients_count: 3 },
      })
    })

    const date = new Date('2026-12-24T23:00:00.000Z')
    assert.deepEqual(await sendSeasonalSms(date), {
      status: 'accepted',
      campaignId: 'christmas-2026',
      attemptedRecipientCount: 3,
      acceptedRecipientCount: 3,
    })
    assert.deepEqual(await sendSeasonalSms(date), {
      status: 'already_sent_or_in_progress',
      campaignId: 'christmas-2026',
      sent: 0,
    })
    assert.deepEqual(providerRequest.to, ['2348012345678', '2348098765432', '2348011111111'])
    assert.equal(providerRequest.body, 'Merry Christmas from RCCG Daystar! May your day be filled with joy, peace, and God\'s blessings.')
    assert.equal(logUpdate.status, 'sent')
    assert.equal(logUpdate.provider_message_id, 'seasonal-campaign')
    assert.ok(Date.parse(logUpdate.sent_at))
    assert.equal(logUpdate.error_code, null)
    assert.equal(providerCalls, 1)
  })
})
