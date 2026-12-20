import { HttpError } from '../utils/http.js'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const contentTypes = ['sermon', 'sunday_school', 'devotional', 'announcement']
const streamPlatforms = ['youtube', 'facebook', 'instagram']
const mediaTypes = {
  'audio/aac': { type: 'audio', extension: '.aac' },
  'audio/mp4': { type: 'audio', extension: '.m4a' },
  'audio/mpeg': { type: 'audio', extension: '.mp3' },
  'audio/ogg': { type: 'audio', extension: '.ogg' },
  'audio/wav': { type: 'audio', extension: '.wav' },
  'audio/webm': { type: 'audio', extension: '.webm' },
  'video/mp4': { type: 'video', extension: '.mp4' },
  'video/ogg': { type: 'video', extension: '.ogv' },
  'video/quicktime': { type: 'video', extension: '.mov' },
  'video/webm': { type: 'video', extension: '.webm' },
}
const maxSermonUploadBytes = 50 * 1024 * 1024
const maxMemberImportRows = 50
const imageTypes = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}
const maxImageUploadBytes = 10 * 1024 * 1024

function requiredText(value, field, maxLength, minLength = 2) {
  if (typeof value !== 'string') throw new HttpError(400, `${field} is required.`)
  const text = value.trim()
  if (text.length < minLength || text.length > maxLength) {
    throw new HttpError(400, `${field} must be between ${minLength} and ${maxLength} characters.`)
  }
  return text
}

export function normalizeDisplayName(value) {
  let name = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : ''
  name = name.replace(/^E{2,}(?=[A-Za-z])/i, 'E')
  name = name.replace(/\s+worker$/i, '')
  return name
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text.`)
  const text = value.trim()
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${field} must be between 1 and ${maxLength} characters.`)
  }
  return text
}

function normalizeBirthDate(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'Enter a valid birthday.')
  }
  const parsedDate = new Date(`${value}T00:00:00.000Z`)
  if (
    Number.isNaN(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== value
    || value > new Date().toISOString().slice(0, 10)
  ) {
    throw new HttpError(400, 'Birthday must be a valid date that is not in the future.')
  }
  return value
}

function normalizeContactPhone(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a phone number with its country code.')
  const phone = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '+')
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new HttpError(400, 'Enter a phone number with its country code.')
  }
  return phone
}

function normalizeEditablePhone(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a valid phone number.')
  let phone = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '+')
  if (/^0\d{10}$/.test(phone)) phone = `+234${phone.slice(1)}`
  if (/^234\d{10}$/.test(phone)) phone = `+${phone}`
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new HttpError(400, 'Enter a phone number with its country code.')
  }
  return phone
}

function normalizeApplicationPhone(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a valid phone number.')
  const phone = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '+')
  if (!/^\+?\d{1,24}$/.test(phone)) {
    throw new HttpError(400, 'Enter a valid phone number.')
  }
  return phone
}

function normalizeEmail(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a valid email address.')
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }
  return email
}

function requireContact(email, phone) {
  if (!email && !phone) throw new HttpError(400, 'Enter an email address or an international phone number.')
}

function driveFileId(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new HttpError(400, 'Enter a valid Google Drive sharing link.')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new HttpError(400, 'Google Drive links must use secure HTTPS without embedded credentials.')
  }
  const hostAllowed = url.hostname === 'drive.google.com'
  const pathId = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/)
  const id = pathId?.[1] || url.searchParams.get('id')
  if (!hostAllowed || !id || !/^[a-zA-Z0-9_-]{10,}$/.test(id)) {
    throw new HttpError(400, 'Use a Google Drive or Google Docs sharing link.')
  }
  return id
}

export function validateMemberApplication(body) {
  const email = normalizeEmail(body.email)
  const phone = normalizeApplicationPhone(body.phone)
  requireContact(email, phone)
  return {
    display_name: requiredText(normalizeDisplayName(body.displayName), 'Full name', 80),
    email,
    phone,
    message: optionalText(body.message, 'Additional information', 1000),
  }
}

export function validateMemberAccount(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Member details must be an object.')
  }
  const email = normalizeEmail(body.email)
  const phone = normalizeEditablePhone(body.phone)
  requireContact(email, phone)
  if (!['member', 'worker', 'pastoral_team'].includes(body.role || 'member')) {
    throw new HttpError(400, 'Choose a supported account role.')
  }
  return {
    display_name: requiredText(normalizeDisplayName(body.displayName), 'Full name', 80),
    email,
    phone,
    role: body.role || 'member',
  }
}

export function validateMemberImport(body) {
  if (!Array.isArray(body?.members) || body.members.length === 0) {
    throw new HttpError(400, 'Select a CSV containing at least one member.')
  }
  if (body.members.length > maxMemberImportRows) {
    throw new HttpError(400, `Import no more than ${maxMemberImportRows} members at a time.`)
  }

  return body.members.map((member, index) => {
    const rowNumber = Number.isSafeInteger(member?.rowNumber) && member.rowNumber >= 2
      ? member.rowNumber
      : index + 2
    try {
      return { rowNumber, account: validateMemberAccount(member) }
    } catch (error) {
      if (error instanceof HttpError && error.statusCode < 500) {
        return { rowNumber, error: error.message }
      }
      throw error
    }
  })
}

export function validateMemberApplicationDecision(body) {
  if (!['approve', 'reject'].includes(body.decision)) {
    throw new HttpError(400, 'Choose approve or reject for the membership application.')
  }
  if (body.role !== undefined && !['member', 'worker', 'pastoral_team'].includes(body.role)) {
    throw new HttpError(400, 'Choose a supported account role.')
  }
  return { decision: body.decision, role: body.role || 'member' }
}

export function validateSermonUpload(body) {
  const mediaType = body.mediaType
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : ''
  const mediaInfo = mediaTypes[mimeType]
  if (!mediaInfo || mediaInfo.type !== mediaType) {
    throw new HttpError(400, 'Choose a supported audio or video file.')
  }
  const size = Number(body.size)
  if (!Number.isSafeInteger(size) || size < 1 || size > maxSermonUploadBytes) {
    throw new HttpError(400, 'Sermon files must be between 1 byte and 50 MB.')
  }
  if (typeof body.fileName !== 'string' || !body.fileName.trim() || body.fileName.length > 200) {
    throw new HttpError(400, 'Choose a file with a valid name.')
  }
  return { mediaType, mimeType, size, extension: mediaInfo.extension }
}

export function validateImageUpload(body) {
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : ''
  const extension = imageTypes[mimeType]
  const size = Number(body.size)
  if (!extension) throw new HttpError(400, 'Upload a JPEG, PNG, or WebP image.')
  if (!Number.isSafeInteger(size) || size < 1 || size > maxImageUploadBytes) {
    throw new HttpError(400, 'Photos must be between 1 byte and 10 MB.')
  }
  if (typeof body.fileName !== 'string' || !body.fileName.trim() || body.fileName.length > 200) {
    throw new HttpError(400, 'Choose an image with a valid file name.')
  }
  return { mimeType, size, extension }
}

function validateImagePath(value, mimeType, prefix) {
  const extension = imageTypes[mimeType]
  const path = typeof value === 'string' ? value : ''
  const name = path.startsWith(prefix) ? path.slice(prefix.length) : ''
  const match = name.match(/^([0-9a-f-]{36})(\.[a-z0-9]{2,5})$/i)
  if (!match || !uuidPattern.test(match[1]) || match[2].toLowerCase() !== extension) {
    throw new HttpError(400, 'Upload the photo again before saving it.')
  }
  return path
}

export function validateProfilePhoto(body, userId) {
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : ''
  if (!imageTypes[mimeType]) throw new HttpError(400, 'Upload a JPEG, PNG, or WebP profile photo.')
  return {
    objectPath: validateImagePath(body.objectPath, mimeType, `${userId}/`),
    mimeType,
  }
}

export function validateMemberGalleryPhoto(body, userId) {
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : ''
  if (!imageTypes[mimeType]) throw new HttpError(400, 'Upload a JPEG, PNG, or WebP image.')
  return {
    object_path: validateImagePath(body.objectPath, mimeType, `${userId}/`),
    mime_type: mimeType,
    caption: optionalText(body.caption, 'Photo caption', 300) || '',
  }
}

export function validateServicePhoto(body) {
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : ''
  if (!imageTypes[mimeType]) throw new HttpError(400, 'Upload a JPEG, PNG, or WebP service photo.')
  const objectPath = typeof body.objectPath === 'string' ? body.objectPath : ''
  const match = objectPath.match(/^services\/([0-9a-f-]{36})(\.[a-z0-9]{2,5})$/i)
  if (!match || !uuidPattern.test(match[1]) || match[2].toLowerCase() !== imageTypes[mimeType]) {
    throw new HttpError(400, 'Upload the service photo again before publishing it.')
  }
  const serviceDate = typeof body.serviceDate === 'string' ? body.serviceDate : ''
  const parsedDate = new Date(`${serviceDate}T00:00:00.000Z`)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate)
    || Number.isNaN(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== serviceDate
  ) {
    throw new HttpError(400, 'Choose a valid service date.')
  }
  return {
    object_path: objectPath,
    mime_type: mimeType,
    caption: requiredText(body.caption, 'Photo caption', 300),
    service_date: serviceDate,
  }
}

export function validateUuid(value, field = 'ID') {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    throw new HttpError(400, `${field} is invalid.`)
  }
  return value
}

export function validateMemberUpdate(body) {
  const displayName = requiredText(normalizeDisplayName(body.displayName), 'Display name', 80)
  if (!['member', 'worker', 'pastoral_team'].includes(body.role)) {
    throw new HttpError(400, 'Choose a supported account role.')
  }
  if (!['active', 'suspended'].includes(body.status)) {
    throw new HttpError(400, 'Choose active or suspended for the account status.')
  }
  const phone = normalizeContactPhone(body.phone)
  const changes = {
    display_name: displayName,
    phone,
    role: body.role,
    status: body.status,
    updated_at: new Date().toISOString(),
  }
  if (Object.prototype.hasOwnProperty.call(body, 'birthDate')) {
    changes.birth_date = normalizeBirthDate(body.birthDate)
  }
  return changes
}

export function validateProfileBirthday(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.prototype.hasOwnProperty.call(body, 'birthDate')) {
    throw new HttpError(400, 'Birthday is required.')
  }
  return {
    birth_date: normalizeBirthDate(body.birthDate),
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
  const department = {
    name: requiredText(body.name, 'Department name', 80),
    description,
  }
  if (body.menuItems !== undefined) {
    department.menu_items = validateDepartmentMenuItems(body.menuItems)
  }
  return department
}

export function validateDepartmentMenuItems(value) {
  if (!Array.isArray(value) || value.length > 12) {
    throw new HttpError(400, 'A department can have up to 12 menu items.')
  }
  const menuItems = value.map((item) => requiredText(item, 'Menu item', 60))
  const normalized = menuItems.map((item) => item.toLowerCase())
  if (new Set(normalized).size !== normalized.length) {
    throw new HttpError(400, 'Department menu items must have unique names.')
  }
  return menuItems
}

export function validateDepartmentPosition(value) {
  if (![
    'head',
    'assistant',
    'executive',
    'member',
    'senior_pastor',
    'assistant_pastor',
    'deacon',
    'deaconess',
    'secretary',
    'financial_secretary',
    'treasurer',
  ].includes(value)) {
    throw new HttpError(400, 'Choose a valid department position.')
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
  let media = {
    media_type: null,
    media_source: null,
    media_url: null,
    media_path: null,
    media_mime_type: null,
  }
  const hasMedia = Boolean(body.mediaSource || body.mediaUrl || body.mediaPath || body.mediaType)
  if (hasMedia && body.contentType === 'announcement') {
    const mimeType = typeof body.mediaMimeType === 'string' ? body.mediaMimeType.toLowerCase() : ''
    const extension = imageTypes[mimeType]
    const path = typeof body.mediaPath === 'string' ? body.mediaPath : ''
    const pathMatch = path.match(/^([0-9a-f-]{36})(\.[a-z0-9]{2,5})$/i)
    if (
      body.mediaType !== 'image'
      || body.mediaSource !== 'supabase'
      || !extension
      || !pathMatch
      || !uuidPattern.test(pathMatch[1])
      || pathMatch[2].toLowerCase() !== extension
    ) {
      throw new HttpError(400, 'Upload a JPEG, PNG, or WebP announcement image before saving this content.')
    }
    media = {
      media_type: 'image',
      media_source: 'supabase',
      media_url: null,
      media_path: path,
      media_mime_type: mimeType,
    }
  } else if (hasMedia && body.contentType !== 'sermon') {
    throw new HttpError(400, 'Images can only be attached to announcements; audio and video can only be attached to sermons.')
  } else if (hasMedia) {
    if (!['audio', 'video'].includes(body.mediaType)) {
      throw new HttpError(400, 'Choose audio or video for the sermon media type.')
    }
    if (body.mediaSource === 'google_drive') {
      const id = driveFileId(body.mediaUrl)
      media = {
        media_type: body.mediaType,
        media_source: 'google_drive',
        media_url: `https://drive.google.com/file/d/${id}/view`,
        media_path: null,
        media_mime_type: null,
      }
    } else if (body.mediaSource === 'supabase') {
      const mimeType = typeof body.mediaMimeType === 'string' ? body.mediaMimeType.toLowerCase() : ''
      const mediaInfo = mediaTypes[mimeType]
      if (!mediaInfo || mediaInfo.type !== body.mediaType) {
        throw new HttpError(400, 'The uploaded file does not match the selected audio or video type.')
      }
      const pathMatch = typeof body.mediaPath === 'string'
        ? body.mediaPath.match(/^([0-9a-f-]{36})(\.[a-z0-9]{2,5})$/i)
        : null
      if (!pathMatch || !uuidPattern.test(pathMatch[1]) || pathMatch[2].toLowerCase() !== mediaInfo.extension) {
        throw new HttpError(400, 'Upload the sermon file again before saving this content.')
      }
      media = {
        media_type: body.mediaType,
        media_source: 'supabase',
        media_url: null,
        media_path: body.mediaPath,
        media_mime_type: mimeType,
      }
    } else {
      throw new HttpError(400, 'Choose Supabase upload or a Google Drive link for sermon media.')
    }
  }
  return {
    content_type: body.contentType,
    title: requiredText(body.title, 'Content title', 150),
    body: requiredText(body.body, 'Content body', 12000),
    scripture_reference: scriptureReference,
    ...media,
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
