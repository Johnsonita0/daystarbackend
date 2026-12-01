import { HttpError } from '../utils/http.js'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const contentTypes = ['sermon', 'sunday_school', 'devotional', 'announcement']
const streamPlatforms = ['youtube', 'facebook', 'instagram']

function requiredText(value, field, maxLength, minLength = 2) {
  if (typeof value !== 'string') throw new HttpError(400, `${field} is required.`)
  const text = value.trim()
  if (text.length < minLength || text.length > maxLength) {
    throw new HttpError(400, `${field} must be between ${minLength} and ${maxLength} characters.`)
  }
  return text
}

export function validateUuid(value, field = 'ID') {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    throw new HttpError(400, `${field} is invalid.`)
  }
  return value
}

export function validateMemberUpdate(body) {
  const displayName = requiredText(body.displayName, 'Display name', 80)
  if (!['member', 'worker'].includes(body.role)) {
    throw new HttpError(400, 'Choose member or worker for the account role.')
  }
  if (!['active', 'suspended'].includes(body.status)) {
    throw new HttpError(400, 'Choose active or suspended for the account status.')
  }
  return {
    display_name: displayName,
    role: body.role,
    status: body.status,
    updated_at: new Date().toISOString(),
  }
}

export function validateDepartment(body) {
  let description = ''
  if (body.description !== undefined) {
    if (typeof body.description !== 'string') {
      throw new HttpError(400, 'Department description must be text.')
    }
    description = body.description.trim()
    if (description.length > 500) {
      throw new HttpError(400, 'Department description must be 500 characters or fewer.')
    }
  }
  return {
    name: requiredText(body.name, 'Department name', 80),
    description,
  }
}

export function validateDepartmentPosition(value) {
  if (!['head', 'executive', 'member'].includes(value)) {
    throw new HttpError(400, 'Choose Head, Executive, or Member for the department position.')
  }
  return value
}

export function validateParishAd(body) {
  let targetUrl = null
  if (body.targetUrl) {
    let url
    try {
      url = new URL(body.targetUrl)
    } catch {
      throw new HttpError(400, 'Enter a valid website link for the advert.')
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new HttpError(400, 'Advert links must use HTTP or HTTPS without embedded credentials.')
    }
    targetUrl = url.toString()
  }

  return {
    title: requiredText(body.title, 'Advert title', 100),
    category: requiredText(body.category, 'Advert category', 60),
    description: requiredText(body.description, 'Advert description', 500),
    target_url: targetUrl,
  }
}

export function validateContentPost(body) {
  if (!contentTypes.includes(body.contentType)) {
    throw new HttpError(400, 'Choose a supported parish content type.')
  }
  if (body.status !== undefined && !['draft', 'published'].includes(body.status)) {
    throw new HttpError(400, 'Choose draft or published for the content status.')
  }
  if (body.scriptureReference !== undefined && typeof body.scriptureReference !== 'string') {
    throw new HttpError(400, 'Scripture reference must be text.')
  }
  const scriptureReference = body.scriptureReference?.trim() || null
  if (scriptureReference && scriptureReference.length > 120) {
    throw new HttpError(400, 'Scripture reference must be 120 characters or fewer.')
  }
  return {
    content_type: body.contentType,
    title: requiredText(body.title, 'Content title', 150),
    body: requiredText(body.body, 'Content body', 12000),
    scripture_reference: scriptureReference,
    status: body.status || 'draft',
    published_at: body.status === 'published' ? new Date().toISOString() : null,
  }
}

export function validateContentStatus(value) {
  if (!['draft', 'published', 'archived'].includes(value)) {
    throw new HttpError(400, 'Choose draft, published, or archived.')
  }
  return value
}

export function validateLiveStream(body) {
  if (!streamPlatforms.includes(body.platform)) {
    throw new HttpError(400, 'Choose YouTube, Facebook, or Instagram for the stream platform.')
  }

  const title = requiredText(body.title, 'Stream title', 100)
  if (typeof body.isLive !== 'boolean') {
    throw new HttpError(400, 'Choose whether the service is live.')
  }

  if (!body.streamUrl && !body.isLive) {
    return { title, platform: body.platform, stream_url: null, is_live: false }
  }

  let url
  try {
    url = new URL(body.streamUrl)
  } catch {
    throw new HttpError(400, 'Enter a valid stream URL.')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new HttpError(400, 'Stream links must use a secure HTTPS address.')
  }

  if (body.platform === 'youtube') {
    const hostAllowed = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)
    const videoId = url.hostname === 'youtu.be'
      ? url.pathname.split('/')[1]
      : url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|live)\/([^/]+)/)?.[1]
    if (!hostAllowed || !/^[\w-]{11}$/.test(videoId || '')) {
      throw new HttpError(400, 'Use a YouTube live, watch, or embed URL containing a video ID.')
    }
  } else if (body.platform === 'facebook') {
    const hostAllowed = ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.watch'].includes(url.hostname)
    if (!hostAllowed || url.pathname === '/') {
      throw new HttpError(400, 'Use a Facebook video or live stream URL.')
    }
  } else {
    const hostAllowed = ['instagram.com', 'www.instagram.com'].includes(url.hostname)
    if (!hostAllowed || url.pathname === '/') {
      throw new HttpError(400, 'Use an Instagram profile or live stream URL.')
    }
  }

  return {
    title,
    platform: body.platform,
    stream_url: url.toString(),
    is_live: body.isLive,
  }
}
