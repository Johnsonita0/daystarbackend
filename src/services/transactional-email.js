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

function socialIconMarkup(platform) {
  const paths = {
    facebook: '<path fill="#1877F2" d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.5-1.5h1.4V5c-.7-.1-1.5-.2-2.3-.2-2.4 0-4 1.5-4 4.2V11H7.5v3h2.6v7z"/>',
    instagram: '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="#E4405F" stroke-width="2.2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="#E4405F" stroke-width="2.2"/><circle cx="17.6" cy="6.5" r="1.2" fill="#E4405F"/>',
    youtube: '<rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0000"/><path d="M10 9v6l5-3z" fill="#fff"/>',
    whatsapp: '<path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21l4.4-1.2A9.5 9.5 0 1 0 12 2.5Z" fill="#25D366"/><path d="M8.1 6.7c-.3 0-.6.1-.8.4-.3.3-.9.9-.9 2.2s.9 2.6 1 2.8c.1.2 1.7 2.8 4.2 3.8 2.1.9 2.5.7 3 .7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2-.1-.1-.3-.2-.6-.3l-1.8-.9c-.2-.1-.4-.1-.6.2l-.8 1c-.2.2-.3.2-.6.1a7.3 7.3 0 0 1-2.1-1.3 7.8 7.8 0 0 1-1.4-1.8c-.2-.3 0-.4.1-.6l.4-.5.3-.5c.1-.2 0-.4 0-.5l-.8-1.9c-.2-.5-.4-.5-.6-.5z" fill="#fff"/>',
    tiktok: '<path d="M14.4 3h3.1c.2 2 1.4 3.5 3.3 4.1v3.2c-1.3 0-2.6-.4-3.7-1.1v6.1a5 5 0 1 1-5-5c.3 0 .7 0 1 .1v3.3a2 2 0 1 0 1.3 1.9z" fill="#25F4EE" transform="translate(-1 0)"/><path d="M14.4 3h3.1c.2 2 1.4 3.5 3.3 4.1v3.2c-1.3 0-2.6-.4-3.7-1.1v6.1a5 5 0 1 1-5-5c.3 0 .7 0 1 .1v3.3a2 2 0 1 0 1.3 1.9z" fill="#FE2C55" transform="translate(1 0)"/><path d="M14.4 3h3.1c.2 2 1.4 3.5 3.3 4.1v3.2c-1.3 0-2.6-.4-3.7-1.1v6.1a5 5 0 1 1-5-5c.3 0 .7 0 1 .1v3.3a2 2 0 1 0 1.3 1.9z" fill="#111"/>',
    x: '<path fill="#000" d="M18.9 2H22l-6.8 7.8L23.2 22H17l-4.9-7.5L5.6 22H2.5l7.2-8.3L1.8 2h6.4l4.4 6.9L18.9 2Zm-1.1 18h1.7L7.3 3.9H5.5L17.8 20Z"/>',
  }
  const pathMarkup = paths[platform]
  if (!pathMarkup) throw new Error(`Unsupported parish social icon: ${platform}`)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle">${pathMarkup}</svg>`
}

function emailMarkup({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl }) {
  const brand = getParishBrand()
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
      const content = socialIconMarkup(platform)
      return url
        ? `<a href="${escapeHtml(url)}" aria-label="${escapeHtml(label)}" style="${style}">${content}</a>`
        : `<span aria-label="${escapeHtml(label)} social link coming soon" style="${style}">${content}</span>`
    }).join('')}</td></tr>`
    : ''
  const footerBrandMarkup = `<tr><td align="center" style="padding:20px 18px 0;background:#f7f9f6;text-align:center"><div style="color:#42664e;font-size:10px;font-weight:700;letter-spacing:1.5px">${escapeHtml(brand.name.toUpperCase())}</div><div style="margin-top:6px;color:#879188;font-size:9px;letter-spacing:1px">${escapeHtml(brand.tagline)}</div></td></tr>`
  const footerDetailsMarkup = `<tr><td align="center" style="padding:12px 18px 20px;background:#f7f9f6;text-align:center"><a href="${escapeHtml(brand.siteUrl)}" style="color:#42664e;font-size:11px;font-weight:700;text-decoration:none">Visit ${escapeHtml(brand.name)}</a><div style="margin-top:8px;color:#879188;font-size:10px">© ${new Date().getFullYear()} ${escapeHtml(brand.name)}</div></td></tr>`
  const logoMarkup = `<a href="${escapeHtml(brand.siteUrl)}" style="display:inline-block;text-decoration:none"><img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.name)}" width="56" height="56" style="display:block;width:56px;height:56px;border:0;border-radius:50%;background:#fff;object-fit:contain"></a>`

  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#f4f7f4;font-family:Arial,sans-serif"><span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span><table role="presentation" style="width:100%;max-width:620px;margin:0 auto;border-collapse:collapse;background:#fff"><tr><td align="center" style="padding:26px 20px;background:#175b37;color:#fff">${logoMarkup}<div style="margin-top:12px;font-size:12px;font-weight:700;letter-spacing:2px">${escapeHtml(brand.name.toUpperCase())}</div><div style="margin-top:7px;color:#d9ecdf;font-size:11px;letter-spacing:1px">${escapeHtml(brand.tagline)}</div></td></tr><tr><td style="padding:32px"><h1 style="margin:0 0 20px;color:#213b2d;font-size:24px">${escapeHtml(title)}</h1>${photoMarkup}${paragraphMarkup}${buttonMarkup}<p style="margin:28px 0 0;padding-top:18px;border-top:1px solid #e8eee9;color:#7a877f;font-size:12px;line-height:1.6">With love,<br><strong>${escapeHtml(brand.name)}</strong></p></td></tr>${footerBrandMarkup}${socialMarkup}${footerDetailsMarkup}</table></body></html>`
}

export async function sendChurchEmail({ to, subject, preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl }) {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from) {
    return { sent: false, reason: 'email_not_configured' }
  }

  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html: emailMarkup({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl }),
        text: `${title}\n\n${paragraphs.join('\n\n')}${buttonUrl ? `\n\n${buttonLabel}: ${buttonUrl}` : ''}`,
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
