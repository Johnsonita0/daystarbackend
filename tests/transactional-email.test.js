import assert from 'node:assert/strict'
import test from 'node:test'
import { sendBirthdayWishEmail, sendChurchEmail } from '../src/services/transactional-email.js'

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
    assert.equal(request.from, 'rccgdaystar <hello@example.com>')
    assert.match(request.html, /RCCG DAYSTAR PARISH/)
    assert.match(request.html, /src="https:\/\/www\.rccgdaystar\.com\.ng\/logo\/logo%201\.png"/)
    assert.match(request.html, /align="center"[^>]*>.*RCCG DAYSTAR PARISH/s)
    assert.match(request.html, /Facebook/)
    assert.match(request.html, /Instagram/)
    assert.equal((request.html.match(/src="https:\/\/www\.rccgdaystar\.com\.ng\/social-icons\/[^"]+\.png"/g) || []).length, 6)
    assert.ok(request.html.includes('href="https://www.facebook.com/share/19zXXsWF9R/?mibextid=wwXIfr"'))
    assert.ok(request.html.includes('href="https://www.instagram.com/rccg_daystar?gwpx=MXRhaGVwYWs3YzY2dg%3D%3D&amp;utm_source=qr"'))
    assert.ok(request.html.includes('href="https://youtube.com/@rccgdaystarzone-h2j?si=AppqtzYkAW8TT6J3"'))
    assert.doesNotMatch(request.html, /<svg\b/)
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

test('birthday email includes the member name and randomly selects one of five wishes', async () => {
  const originalFetch = global.fetch
  const originalApiKey = process.env.RESEND_API_KEY
  const originalFrom = process.env.RESEND_FROM_EMAIL
  const originalAppUrl = process.env.PUBLIC_APP_URL
  const originalRandom = Math.random
  let request
  process.env.RESEND_API_KEY = 'test-key'
  process.env.RESEND_FROM_EMAIL = 'Daystar <hello@example.com>'
  process.env.PUBLIC_APP_URL = 'https://www.rccgdaystar.com.ng'
  global.fetch = async (_url, options) => {
    request = JSON.parse(options.body)
    return { ok: true }
  }

  try {
    const wishes = new Set()
    for (const randomValue of [0, 0.2, 0.4, 0.6, 0.8]) {
      Math.random = () => randomValue
      await sendBirthdayWishEmail({ email: 'member@example.com', displayName: 'Imeobong' })
      assert.equal(request.subject, 'Happy Birthday, Imeobong!')
      assert.match(request.html, /Happy Birthday, Imeobong!/)
      wishes.add(request.text.split('\n\n')[1])
    }
    assert.equal(wishes.size, 5)
  } finally {
    global.fetch = originalFetch
    Math.random = originalRandom
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalApiKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
    if (originalAppUrl === undefined) delete process.env.PUBLIC_APP_URL
    else process.env.PUBLIC_APP_URL = originalAppUrl
  }
})
