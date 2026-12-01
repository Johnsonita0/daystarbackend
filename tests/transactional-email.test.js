import assert from 'node:assert/strict'
import test from 'node:test'
import { sendChurchEmail } from '../src/services/transactional-email.js'

test('branded email includes a safe celebrant photo', async () => {
  const originalFetch = global.fetch
  const originalApiKey = process.env.RESEND_API_KEY
  const originalFrom = process.env.RESEND_FROM_EMAIL
  let request
  process.env.RESEND_API_KEY = 'test-key'
  process.env.RESEND_FROM_EMAIL = 'Daystar <hello@example.com>'
  global.fetch = async (_url, options) => {
    request = JSON.parse(options.body)
    return { ok: true }
  }

  try {
    await sendChurchEmail({
      to: 'member@example.com',
      subject: 'Happy birthday',
      preheader: 'A Daystar birthday wish',
      title: 'Happy birthday, Ada!',
      paragraphs: ['The Daystar family celebrates you.'],
      imageUrl: 'https://images.example.com/ada.jpg',
    })
    assert.match(request.html, /RCCG DAYSTAR PARISH/)
    assert.match(request.html, /src="https:\/\/images\.example\.com\/ada\.jpg"/)
    assert.match(request.html, /alt="Birthday celebrant"/)
  } finally {
    global.fetch = originalFetch
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalApiKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
  }
})

test('branded email omits a non-HTTPS image URL', async () => {
  const originalFetch = global.fetch
  const originalApiKey = process.env.RESEND_API_KEY
  const originalFrom = process.env.RESEND_FROM_EMAIL
  let request
  process.env.RESEND_API_KEY = 'test-key'
  process.env.RESEND_FROM_EMAIL = 'Daystar <hello@example.com>'
  global.fetch = async (_url, options) => {
    request = JSON.parse(options.body)
    return { ok: true }
  }

  try {
    await sendChurchEmail({
      to: 'member@example.com',
      subject: 'Happy birthday',
      preheader: 'A Daystar birthday wish',
      title: 'Happy birthday, Ada!',
      paragraphs: ['The Daystar family celebrates you.'],
      imageUrl: 'javascript:alert(1)',
    })
    assert.doesNotMatch(request.html, /<img/)
  } finally {
    global.fetch = originalFetch
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalApiKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
  }
})
