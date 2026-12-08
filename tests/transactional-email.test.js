import assert from 'node:assert/strict'
import test from 'node:test'
import { sendChurchEmail } from '../src/services/transactional-email.js'

test('branded email includes a safe celebrant photo', async () => {
  const originalFetch = global.fetch
  const originalApiKey = process.env.RESEND_API_KEY
  const originalFrom = process.env.RESEND_FROM_EMAIL
  const originalAppUrl = process.env.PUBLIC_APP_URL
  let request
  process.env.RESEND_API_KEY = 'test-key'
  process.env.RESEND_FROM_EMAIL = 'Daystar <hello@example.com>'
  process.env.PUBLIC_APP_URL = 'https://www.rccgdaystar.com.ng'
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
    assert.match(request.html, /src="https:\/\/www\.rccgdaystar\.com\.ng\/logo\/logo%201\.png"/)
    assert.match(request.html, /align="center"[^>]*>.*RCCG DAYSTAR PARISH/s)
    assert.match(request.html, /Facebook/)
    assert.match(request.html, /Instagram/)
    assert.equal((request.html.match(/<svg\b/g) || []).length, 6)
    assert.doesNotMatch(request.html, /href=""/)
    assert.match(request.html, /Visit RCCG Daystar Parish/)
    assert.match(request.html, /src="https:\/\/images\.example\.com\/ada\.jpg"/)
    assert.match(request.html, /alt="Birthday celebrant"/)
  } finally {
    global.fetch = originalFetch
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalApiKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
    if (originalAppUrl === undefined) delete process.env.PUBLIC_APP_URL
    else process.env.PUBLIC_APP_URL = originalAppUrl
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
    assert.doesNotMatch(request.html, /alt="Birthday celebrant"/)
    assert.doesNotMatch(request.html, /javascript:alert\(1\)/)
  } finally {
    global.fetch = originalFetch
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalApiKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
  }
})
