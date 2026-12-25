import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getBulkSmsPreview,
  sendBulkSmsToMembers,
} from '../src/services/bulk-sms-campaign.js'

async function withBulkSmsEnvironment(run) {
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

test('Bulk SMS preview includes all users regardless of SMS preference across roles and statuses', async (t) => {
  await withBulkSmsEnvironment(async () => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.pathname, '/rest/v1/user_profiles')
      assert.equal(requestUrl.searchParams.has('role'), false)
      assert.equal(requestUrl.searchParams.has('status'), false)
      assert.equal(requestUrl.searchParams.get('select').includes('sms_opt_in'), false)
      return Response.json([
        { id: 'one', display_name: 'Member One', phone: '08012345678', role: 'member', status: 'active', sms_opt_in: true },
        { id: 'two', display_name: 'Member Two', phone: '+234 801 234 5678', role: 'worker', status: 'active', sms_opt_in: true },
        { id: 'three', display_name: 'Member Three', phone: '08098765432', role: 'pastoral_team', status: 'suspended', sms_opt_in: true },
        { id: 'four', display_name: 'Admin Four', phone: '08011111111', role: 'admin', status: 'pending', sms_opt_in: true },
        { id: 'five', display_name: 'Member Five', phone: '08022222222', role: 'member', status: 'pending', sms_opt_in: false },
        { id: 'six', display_name: 'Member Six', phone: '', role: 'member', status: 'pending', sms_opt_in: true },
        { id: 'seven', display_name: 'Member Seven', phone: 'not-a-number', role: 'member', status: 'suspended', sms_opt_in: true },
        { id: 'eight', display_name: 'Member Eight', phone: '08098765432', role: 'member', status: 'active', sms_opt_in: true },
        { id: 'nine', display_name: 'Member Nine', phone: '08033333333', role: 'member', status: 'active', sms_opt_in: null },
      ])
    })

    assert.deepEqual(await getBulkSmsPreview(), {
      smsConfigured: true,
      missingConfig: [],
      profileCount: 9,
      recipientCount: 5,
      validPhoneProfileCount: 7,
      recipients: [
        { id: 'one', displayName: 'Member One', phone: '08012345678', role: 'member', status: 'active' },
        { id: 'three', displayName: 'Member Three', phone: '08098765432', role: 'pastoral_team', status: 'suspended' },
        { id: 'four', displayName: 'Admin Four', phone: '08011111111', role: 'admin', status: 'pending' },
        { id: 'five', displayName: 'Member Five', phone: '08022222222', role: 'member', status: 'pending' },
        { id: 'nine', displayName: 'Member Nine', phone: '08033333333', role: 'member', status: 'active' },
      ],
      missingPhoneCount: 1,
      invalidPhoneCount: 1,
      duplicatePhoneCount: 2,
    })
  })
})

test('Bulk SMS sends once to all users regardless of preference and rejects a stale count', async (t) => {
  await withBulkSmsEnvironment(async () => {
    let providerRequest
    let providerCalls = 0
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const requestUrl = new URL(url)
      if (requestUrl.pathname === '/rest/v1/user_profiles') {
        assert.equal(requestUrl.searchParams.has('role'), false)
        assert.equal(requestUrl.searchParams.has('status'), false)
        assert.equal(requestUrl.searchParams.get('select').includes('sms_opt_in'), false)
        return Response.json([
          { id: 'one', display_name: 'Member One', phone: '08012345678', role: 'member', status: 'active', sms_opt_in: true },
          { id: 'two', display_name: 'Worker Two', phone: '08098765432', role: 'worker', status: 'suspended', sms_opt_in: true },
          { id: 'three', display_name: 'Member Three', phone: '08033333333', role: 'member', status: 'active', sms_opt_in: false },
        ])
      }
      providerCalls += 1
      providerRequest = JSON.parse(options.body)
      return Response.json({
        status: 'success',
        data: { message_id: 'campaign-id', recipients_count: 3 },
      })
    })

    assert.deepEqual(await sendBulkSmsToMembers({
      message: '  Parish update  ',
      expectedRecipientCount: 3,
    }), {
      status: 'accepted',
      attemptedRecipientCount: 3,
      acceptedRecipientCount: 3,
    })
    assert.deepEqual(providerRequest.to, ['2348012345678', '2348098765432', '2348033333333'])
    assert.equal(providerRequest.body, 'Parish update')

    await assert.rejects(sendBulkSmsToMembers({
      message: 'Parish update',
      expectedRecipientCount: 4,
    }), { statusCode: 409 })
    assert.equal(providerCalls, 1)
  })
})

test('Bulk SMS sends only the selected eligible user', async (t) => {
  await withBulkSmsEnvironment(async () => {
    let providerRequest
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const requestUrl = new URL(url)
      if (requestUrl.pathname === '/rest/v1/user_profiles') {
        return Response.json([
          { id: 'one', display_name: 'Member One', phone: '08012345678', role: 'member', status: 'active', sms_opt_in: true },
          { id: 'two', display_name: 'Worker Two', phone: '08098765432', role: 'worker', status: 'suspended', sms_opt_in: true },
        ])
      }
      providerRequest = JSON.parse(options.body)
      return Response.json({
        status: 'success',
        data: { message_id: 'campaign-id', recipients_count: 1 },
      })
    })

    assert.deepEqual(await sendBulkSmsToMembers({
      message: 'Selected update',
      audienceMode: 'selected',
      selectedRecipientIds: ['two'],
      expectedRecipientCount: 1,
    }), {
      status: 'accepted',
      attemptedRecipientCount: 1,
      acceptedRecipientCount: 1,
    })
    assert.deepEqual(providerRequest.to, ['2348098765432'])
  })
})

test('Bulk SMS rejects selected users who no longer have a valid phone number', async (t) => {
  await withBulkSmsEnvironment(async () => {
    let providerCalls = 0
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (new URL(url).pathname === '/rest/v1/user_profiles') {
        return Response.json([
          { id: 'one', display_name: 'Member One', phone: '', sms_opt_in: false },
        ])
      }
      providerCalls += 1
      return Response.json({ status: 'success', data: { recipients_count: 0 } })
    })

    await assert.rejects(sendBulkSmsToMembers({
      message: 'Selected update',
      audienceMode: 'selected',
      selectedRecipientIds: ['one'],
      expectedRecipientCount: 1,
    }), { statusCode: 409 })
    assert.equal(providerCalls, 0)
  })
})
