import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { createAdminMember } from '../src/services/admin-management.js'

test('welcome email sends a three-day password setup link without exposing the temporary password', async (t) => {
  const environmentKeys = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'RESEND_API_KEY',
    'RESEND_FROM_EMAIL',
    'PUBLIC_APP_URL',
  ]
  const savedEnvironment = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]))
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  process.env.RESEND_API_KEY = 'test-resend-key'
  process.env.RESEND_FROM_EMAIL = 'RCCG Daystar <hello@example.com>'
  process.env.PUBLIC_APP_URL = 'https://www.rccgdaystar.com.ng'

  const userId = '123e4567-e89b-12d3-a456-426614174000'
  let authRequest
  let tokenRequest
  let emailRequest
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/auth/v1/admin/users') && options.method === 'POST') {
      authRequest = { url, options }
      return Response.json({ user: { id: userId } })
    }
    if (url.pathname.endsWith('/rest/v1/user_profiles')) {
      return Response.json([{
        id: userId,
        display_name: 'Imeobong Test',
        email: 'member@example.com',
        phone: '+2348012345678',
        worker_id: null,
        role: 'member',
        status: 'active',
        must_change_password: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      }])
    }
    if (url.pathname.endsWith('/rest/v1/password_setup_tokens')) {
      tokenRequest = { url, options }
      return new Response(null, { status: 204 })
    }
    if (url.href === 'https://api.resend.com/emails') {
      emailRequest = JSON.parse(options.body)
      return Response.json({ id: 'test-email-id' })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  try {
    const result = await createAdminMember({
      displayName: 'Imeobong Test',
      email: 'member@example.com',
      phone: '+2348012345678',
      role: 'member',
    })
    const setupLink = emailRequest.html.match(/href="(https:\/\/www\.rccgdaystar\.com\.ng\/setup-password#token=[A-Za-z0-9_-]{43})"/)?.[1]
    const token = setupLink ? new URL(setupLink).hash.slice('#token='.length) : ''
    const tokenRecord = JSON.parse(tokenRequest.options.body)
    const emailContent = `${emailRequest.html}\n${emailRequest.text}`

    assert.equal(result.emailNotification.sent, true)
    assert.equal(result.temporaryPassword.length, 12)
    assert.equal(JSON.parse(authRequest.options.body).password, result.temporaryPassword)
    assert.equal(tokenRequest.url.searchParams.get('on_conflict'), 'user_id')
    assert.equal(tokenRecord.token_hash, createHash('sha256').update(token).digest('hex'))
    assert.match(emailContent, /one-time setup link expires in 3 days/i)
    assert.match(emailContent, /Set your password/)
    assert.match(emailContent, /temporary password remains available/i)
    assert.equal(emailContent.includes(result.temporaryPassword), false)
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
