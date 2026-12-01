import { HttpError } from '../utils/http.js'

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function emailMarkup({ preheader, title, paragraphs, buttonUrl, buttonLabel, imageUrl }) {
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

  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f7f4;font-family:Arial,sans-serif"><span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span><table role="presentation" style="width:100%;max-width:620px;margin:0 auto;border-collapse:collapse;background:#fff"><tr><td style="padding:28px 32px;background:#175b37;color:#fff"><div style="font-size:12px;font-weight:700;letter-spacing:2px">RCCG DAYSTAR PARISH</div><div style="margin-top:7px;font-size:13px;color:#d9ecdf">FAITH · FAMILY · FELLOWSHIP</div></td></tr><tr><td style="padding:32px"><h1 style="margin:0 0 20px;color:#213b2d;font-size:24px">${escapeHtml(title)}</h1>${photoMarkup}${paragraphMarkup}${buttonMarkup}<p style="margin:28px 0 0;padding-top:18px;border-top:1px solid #e8eee9;color:#7a877f;font-size:12px;line-height:1.6">With love,<br><strong>RCCG Daystar Parish</strong></p></td></tr></table></body></html>`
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
  return sendChurchEmail({
    to: member.email,
    subject: `Happy Birthday, ${displayName}!`,
    preheader: `The Daystar family is celebrating you today, ${displayName}.`,
    title: `Happy Birthday, ${displayName}!`,
    paragraphs: [
      `Today, the Daystar family celebrates you and thanks God for your life.`,
      'May your new year be filled with joy, peace, good health, and abundant blessings. We wish you a wonderful birthday!',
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
