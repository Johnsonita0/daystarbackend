import { HttpError } from '../utils/http.js'
import { getParishBrand } from '../config/parish-brand.js'

const birthdayWishes = [
  "May your birthday be filled with laughter, surrounded by love, and crowned with God's abundant goodness.",
  'May this new year open doors of purpose, deepen your joy, and bring peace to every part of your life.',
  'You are a gift to the Daystar family; may today remind you how deeply you are loved and appreciated.',
  "May God's grace light your path, strengthen your heart, and make the year ahead your most joyful yet.",
  'Wishing you a day as wonderful as you are and a year overflowing with faith, hope, and beautiful new memories.',
]

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function socialIconMarkup(platform, siteUrl) {
  const iconUrl = `${siteUrl}/social-icons/${encodeURIComponent(platform)}.png`
  return `<img src="${escapeHtml(iconUrl)}" alt="" width="22" height="22" style="display:inline-block;width:22px;height:22px;border:0;vertical-align:middle">`
}

function emailMarkup({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl, christmasLights = false }) {
  const brand = getParishBrand()
  const christmasLightsMarkup = christmasLights
    ? `<tr><td align="center" style="padding:10px 12px;background:#124b2d"><table role="presentation" style="border-collapse:collapse"><tr>${['#ef4444', '#facc15', '#3b82f6', '#ffffff', '#facc15', '#ef4444', '#3b82f6', '#ffffff', '#ef4444', '#facc15', '#3b82f6', '#ffffff'].map((color) => `<td align="center" style="padding:0 7px"><span style="display:inline-block;width:11px;height:11px;border:1px solid rgba(255,255,255,.55);border-radius:50%;background:${color};box-shadow:0 0 8px ${color}">&nbsp;</span></td>`).join('')}</tr></table></td></tr>`
    : ''
  const paragraphMarkup = paragraphs
    .map((paragraph) => `<p style="margin:0 0 16px;color:#425466;font-size:15px;line-height:1.7">${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`)
    .join('')
  let photoMarkup = ''
  if (imageUrl) {
    try {
      const photo = new URL(imageUrl)
      if (photo.protocol === 'https:') {
        photoMarkup = `<p style="margin:0 0 24px;text-align:center"><img src="${escapeHtml(photo.href)}" alt="Birthday celebrant" width="160" style="display:inline-block;width:160px;height:160px;border-radius:50%;object-fit:cover"></p>`
      }
    } catch {
      photoMarkup = ''
    }
  }
  const buttonMarkup = buttonUrl && buttonLabel
    ? `<p style="margin:24px 0"><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;padding:12px 20px;border-radius:6px;color:#fff;background:#23784a;font-weight:700;text-decoration:none">${escapeHtml(buttonLabel)}</a></p>`
    : ''
  const socialMarkup = brand.socialLinks.length
    ? `<tr><td align="center" style="padding:16px 12px;background:#f7f9f6;text-align:center">${brand.socialLinks.map(({ platform, label, url, color }) => {
      const style = `display:inline-block;width:38px;height:38px;margin:0 5px 7px;border:1px solid ${escapeHtml(color)};border-radius:50%;background:#fff;line-height:38px;text-align:center;text-decoration:none`
      const content = socialIconMarkup(platform, brand.siteUrl)
      return url
        ? `<a href="${escapeHtml(url)}" aria-label="${escapeHtml(label)}" style="${style}">${content}</a>`
        : `<span aria-label="${escapeHtml(label)} social link coming soon" style="${style}">${content}</span>`
    }).join('')}</td></tr>`
    : ''
  const footerBrandMarkup = `<tr><td align="center" style="padding:20px 18px 0;background:#f7f9f6;text-align:center"><div style="color:#42664e;font-size:10px;font-weight:700;letter-spacing:1.5px">${escapeHtml(brand.name.toUpperCase())}</div><div style="margin-top:6px;color:#879188;font-size:9px;letter-spacing:1px">${escapeHtml(brand.tagline)}</div></td></tr>`
  const footerDetailsMarkup = `<tr><td align="center" style="padding:12px 18px 20px;background:#f7f9f6;text-align:center"><a href="${escapeHtml(brand.siteUrl)}" style="color:#42664e;font-size:11px;font-weight:700;text-decoration:none">Visit ${escapeHtml(brand.name)}</a><div style="margin-top:8px;color:#879188;font-size:10px">© ${new Date().getFullYear()} ${escapeHtml(brand.name)}</div></td></tr>`
  const logoMarkup = `<a href="${escapeHtml(brand.siteUrl)}" style="display:inline-block;text-decoration:none"><img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.name)}" width="56" height="56" style="display:block;width:56px;height:56px;border:0;border-radius:50%;background:#fff;object-fit:contain"></a>`

  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#f4f7f4;font-family:Arial,sans-serif"><span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span><table role="presentation" style="width:100%;max-width:620px;margin:0 auto;border-collapse:collapse;background:#fff"><tr><td align="center" style="padding:26px 20px;background:#175b37;color:#fff">${logoMarkup}<div style="margin-top:12px;font-size:12px;font-weight:700;letter-spacing:2px">${escapeHtml(brand.name.toUpperCase())}</div><div style="margin-top:7px;color:#d9ecdf;font-size:11px;letter-spacing:1px">${escapeHtml(brand.tagline)}</div></td></tr>${christmasLightsMarkup}<tr><td style="padding:32px"><h1 style="margin:0 0 20px;color:#213b2d;font-size:24px">${escapeHtml(title)}</h1>${photoMarkup}${paragraphMarkup}${buttonMarkup}<p style="margin:28px 0 0;padding-top:18px;border-top:1px solid #e8eee9;color:#7a877f;font-size:12px;line-height:1.6">With love,<br><strong>${escapeHtml(brand.name)}</strong></p></td></tr>${footerBrandMarkup}${socialMarkup}${footerDetailsMarkup}</table></body></html>`
}

function getEmailConfig() {
  const apiKey = process.env.RESEND_API_KEY
  const configuredFrom = process.env.RESEND_FROM_EMAIL?.trim()
  if (!apiKey || !configuredFrom) return null
  const emailAddressMatch = configuredFrom.match(/<([^<>]+)>/)
  const emailAddress = emailAddressMatch ? emailAddressMatch[1].trim() : configuredFrom
  return { apiKey, from: `rccgdaystar <${emailAddress}>` }
}

function createEmailContent({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl, christmasLights }) {
  return {
    html: emailMarkup({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl, christmasLights }),
    text: `${title}\n\n${paragraphs.join('\n\n')}${buttonUrl ? `\n\n${buttonLabel}: ${buttonUrl}` : ''}`,
  }
}

export async function sendChurchEmail({
  to,
  subject,
  preheader,
  title,
  paragraphs,
  buttonUrl,
  buttonLabel,
  imageUrl,
  christmasLights,
}) {
  const config = getEmailConfig()
  if (!config) return { sent: false, reason: 'email_not_configured' }

  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        subject,
        ...createEmailContent({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl, christmasLights }),
      }),
    })
  } catch (error) {
    console.error('Church email delivery request failed:', error)
    throw new HttpError(502, 'The email could not be delivered. Please try again.')
  }

  if (!response.ok) {
    console.error('Church email delivery failed with status:', response.status)
    throw new HttpError(502, 'The email provider could not deliver this message.')
  }
  return { sent: true }
}

export async function sendChurchEmailBatch({
  recipients,
  subject,
  preheader,
  title,
  paragraphs,
  christmasLights = false,
  idempotencyKey,
}) {
  const config = getEmailConfig()
  if (!config) throw new HttpError(503, 'Email sending is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.')
  if (!Array.isArray(recipients) || !recipients.length) {
    throw new HttpError(400, 'Choose at least one valid email recipient.')
  }
  if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new HttpError(400, 'An email campaign idempotency key is required.')
  }

  const batchSize = 100
  for (let start = 0; start < recipients.length; start += batchSize) {
    const batch = recipients.slice(start, start + batchSize)
    const content = createEmailContent({ preheader, title, paragraphs, christmasLights })
    const messages = batch.map((recipient) => ({
      from: config.from,
      to: [recipient],
      subject,
      ...content,
    }))
    let response
    try {
      response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.apiKey}`,
          'content-type': 'application/json',
          'Idempotency-Key': `${idempotencyKey}-${Math.floor(start / batchSize)}`,
        },
        body: JSON.stringify(messages),
      })
    } catch (error) {
      console.error('Church email batch request failed:', error)
      throw new HttpError(502, 'The email provider could not be reached. Please check the provider report before retrying.')
    }

    if (!response.ok) {
      console.error('Church email batch delivery failed with status:', response.status)
      throw new HttpError(502, 'The email provider did not accept the full email batch. Check its delivery report before retrying.')
    }
    let result
    try {
      result = await response.json()
    } catch {
      throw new HttpError(502, 'The email provider returned an invalid batch response. Check its delivery report before retrying.')
    }
    if (!Array.isArray(result.data) || result.data.length !== batch.length) {
      throw new HttpError(502, 'The email provider did not confirm every message in the batch. Check its delivery report before retrying.')
    }
  }

  return { sentCount: recipients.length }
}

export async function sendBirthdayWishEmail(member) {
  const displayName = member.displayName || 'Daystar member'
  const birthdayWish = birthdayWishes[Math.floor(Math.random() * birthdayWishes.length)]
  return sendChurchEmail({
    to: member.email,
    subject: `Happy Birthday, ${displayName}!`,
    preheader: `The Daystar family is celebrating you today, ${displayName}.`,
    title: `Happy Birthday, ${displayName}!`,
    paragraphs: [
      birthdayWish,
      'May God continue to bless and keep you in the year ahead.',
    ],
    imageUrl: member.avatarUrl,
  })
}

export async function sendPasswordChangedNotification(user) {
  if (!user.email) return { sent: false, reason: 'email_not_available' }
  return sendChurchEmail({
    to: user.email,
    subject: 'Your Daystar password was updated',
    preheader: 'A password change was made to your Daystar account.',
    title: 'Your password was updated',
    paragraphs: [
      `Hello ${user.displayName || 'Daystar member'},`,
      'The password for your Daystar Connect account was changed successfully. If you did not make this change, contact the parish administrator as soon as possible.',
    ],
  })
}

export async function sendMemberWelcomeEmail(member) {
  if (!member.email) return { sent: false, reason: 'email_not_available' }
  return sendChurchEmail({
    to: member.email,
    subject: 'Welcome to RCCG Daystar Parish',
    preheader: `Welcome to the Daystar family, ${member.displayName || 'Daystar member'}.`,
    title: 'Welcome to the Daystar family',
    paragraphs: [
      `Hello ${member.displayName || 'Daystar member'},`,
      'Your RCCG Daystar Parish account has been created.',
      `Sign-in name: ${member.loginIdentifier}`,
      `Temporary password: ${member.temporaryPassword}`,
      'Please sign in and change your password immediately.',
    ],
    buttonUrl: `${getParishBrand().siteUrl}/app/signin`,
    buttonLabel: 'Sign in to Daystar Connect',
  })
}
