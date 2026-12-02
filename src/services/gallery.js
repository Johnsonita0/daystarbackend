import { randomUUID } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import {
  validateImageUpload,
  validateMemberGalleryPhoto,
  validateProfilePhoto,
  validateServicePhoto,
  validateUuid,
} from '../validators/admin.js'
import {
  getSupabaseConfig,
  supabaseRestRequest,
  supabaseStorageRequest,
} from './supabase.js'

const profileBucket = 'profile-photos'
const memberGalleryBucket = 'member-gallery'
const serviceGalleryBucket = 'service-gallery'

async function readJson(response, message) {
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Supabase photo gallery request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  const rows = await readJson(response, message)
  if (!Array.isArray(rows)) throw new HttpError(502, message)
  return rows
}

function encodedPath(path) {
  return path.split('/').map(encodeURIComponent).join('/')
}

function storageUrl(baseUrl, bucket, path, visibility) {
  return `${baseUrl}/storage/v1/object/${visibility}/${bucket}/${encodedPath(path)}`
}

async function createImageUploadUrl(body, bucket, objectPath) {
  const file = validateImageUpload(body)
  const { url, anonKey } = getSupabaseConfig({ requireAnonKey: true })
  const path = `${objectPath}${file.extension}`
  const response = await supabaseStorageRequest(
    `/object/upload/sign/${bucket}/${encodedPath(path)}`,
    { body: {} },
  )
  if (!response.ok) {
    console.error('Supabase photo upload URL request failed with status:', response.status)
    throw new HttpError(502, 'A photo upload link could not be created.')
  }
  const signedData = await readJson(response, 'A photo upload link could not be created.')
  if (typeof signedData.url !== 'string') {
    throw new HttpError(502, 'Supabase returned an invalid photo upload link.')
  }
  return {
    uploadUrl: new URL(signedData.url.replace(/^\/+/, ''), `${url}/storage/v1/`).toString(),
    objectPath: path,
    mimeType: file.mimeType,
    publicApiKey: anonKey,
    ...(bucket === memberGalleryBucket
      ? {}
      : { publicUrl: storageUrl(url, bucket, path, 'public') }),
  }
}

async function canPublishServicePhotos(profileId) {
  const response = await supabaseRestRequest('rpc/can_publish_service_photos', {
    method: 'POST',
    body: { p_profile_id: profileId },
  })
  if (!response.ok) {
    console.error('Service photo permission check failed with status:', response.status)
    throw new HttpError(502, 'Media department access could not be checked.')
  }
  return (await readJson(response, 'Media department access could not be checked.')) === true
}

export async function createProfilePhotoUploadUrl(body, profileId) {
  const file = validateImageUpload(body)
  const upload = await createImageUploadUrl(body, profileBucket, `${profileId}/${randomUUID()}`)
  return { ...upload, mimeType: file.mimeType }
}

export async function saveProfilePhoto(body, profileId) {
  const photo = validateProfilePhoto(body, profileId)
  const { url } = getSupabaseConfig()
  const avatarUrl = `${storageUrl(url, profileBucket, photo.objectPath, 'public')}?v=${Date.now()}`
  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: { avatar_url: avatarUrl, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your profile photo could not be saved.')
  if (!rows[0]) throw new HttpError(404, 'Your member profile could not be found.')
  return { avatarUrl }
}

export async function createBirthdayPhotoUploadUrl(body, profileId) {
  const file = validateImageUpload(body)
  const upload = await createImageUploadUrl(body, profileBucket, `${profileId}/${randomUUID()}`)
  return { ...upload, mimeType: file.mimeType }
}

export async function saveBirthdayPhoto(body, profileId) {
  const photo = validateProfilePhoto(body, profileId)
  const { url } = getSupabaseConfig()
  const birthdayPhotoUrl = `${storageUrl(url, profileBucket, photo.objectPath, 'public')}?v=${Date.now()}`
  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: { birthday_photo_url: birthdayPhotoUrl, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your birthday photo could not be saved.')
  if (!rows[0]) throw new HttpError(404, 'Your member profile could not be found.')
  return { birthdayPhotoUrl }
}

export async function createMemberGalleryUploadUrl(body, profileId) {
  const file = validateImageUpload(body)
  const upload = await createImageUploadUrl(
    body,
    memberGalleryBucket,
    `${profileId}/${randomUUID()}`,
  )
  return { ...upload, mimeType: file.mimeType }
}

export async function createMemberGalleryPhoto(body, profileId) {
  const photo = validateMemberGalleryPhoto(body, profileId)
  const response = await supabaseRestRequest('member_gallery_photos', {
    method: 'POST',
    body: { ...photo, profile_id: profileId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your gallery photo could not be saved.')
  return rows[0]
}

export async function listMemberGalleryPhotos(profileId) {
  const response = await supabaseRestRequest('member_gallery_photos', {
    query: {
      select: 'id,object_path,caption,mime_type,created_at',
      profile_id: `eq.${profileId}`,
      order: 'created_at.desc',
      limit: '100',
    },
  })
  const rows = await readRows(response, 'Your photo gallery could not be loaded.')
  const { url } = getSupabaseConfig()
  return Promise.all(rows.map(async (row) => {
    const path = encodedPath(row.object_path)
    const signedResponse = await supabaseStorageRequest(
      `/object/sign/${memberGalleryBucket}/${path}`,
      { body: { expiresIn: 3600 } },
    )
    if (!signedResponse.ok) {
      console.error('Private gallery photo URL request failed with status:', signedResponse.status)
      throw new HttpError(502, 'A photo in your gallery could not be loaded.')
    }
    const signedData = await readJson(signedResponse, 'A photo in your gallery could not be loaded.')
    if (typeof signedData.signedURL !== 'string') {
      throw new HttpError(502, 'Supabase returned an invalid private photo link.')
    }
    const signedUrl = new URL(signedData.signedURL.replace(/^\/+/, ''), `${url}/storage/v1/`).toString()
    return { ...row, signed_url: signedUrl }
  }))
}

export async function createServicePhotoUploadUrl(body, profileId) {
  const allowed = await canPublishServicePhotos(profileId)
  if (!allowed) throw new HttpError(403, 'Only the Media department can publish service photos.')
  const file = validateImageUpload(body)
  const upload = await createImageUploadUrl(
    body,
    serviceGalleryBucket,
    `services/${randomUUID()}`,
  )
  return { ...upload, mimeType: file.mimeType }
}

export async function createServicePhoto(body, profileId) {
  if (!(await canPublishServicePhotos(profileId))) {
    throw new HttpError(403, 'Only the Media department can publish service photos.')
  }
  const photo = validateServicePhoto(body)
  const { url } = getSupabaseConfig()
  const response = await supabaseRestRequest('service_photos', {
    method: 'POST',
    body: {
      caption: photo.caption,
      service_date: photo.service_date,
      object_path: photo.object_path,
      photo_url: storageUrl(url, serviceGalleryBucket, photo.object_path, 'public'),
      created_by: profileId,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The service photo could not be published.')
  return rows[0]
}

export async function listServicePhotos(profileId, { savedOnly = false } = {}) {
  const response = await supabaseRestRequest('service_photos', {
    query: {
      select: 'id,caption,service_date,photo_url,created_at,saved:member_saved_service_photos(profile_id)',
      'saved.profile_id': `eq.${profileId}`,
      order: 'service_date.desc,created_at.desc',
      limit: '100',
    },
  })
  const rows = await readRows(response, 'Service photos could not be loaded.')
  const photos = rows.map((row) => ({
    id: row.id,
    caption: row.caption,
    serviceDate: row.service_date,
    photoUrl: row.photo_url,
    createdAt: row.created_at,
    isSaved: (row.saved || []).some((saved) => saved.profile_id === profileId),
  }))
  const canPost = await canPublishServicePhotos(profileId)
  return {
    canPost,
    photos: savedOnly ? photos.filter((photo) => photo.isSaved) : photos,
  }
}

export async function saveServicePhoto(photoId, profileId) {
  const id = validateUuid(photoId, 'Photo ID')
  const response = await supabaseRestRequest('member_saved_service_photos', {
    method: 'POST',
    query: { on_conflict: 'profile_id,photo_id' },
    body: { profile_id: profileId, photo_id: id },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'The service photo could not be saved to your dashboard.')
  return { saved: true, photoId: rows[0]?.photo_id || id }
}

export async function removeSavedServicePhoto(photoId, profileId) {
  const id = validateUuid(photoId, 'Photo ID')
  const response = await supabaseRestRequest('member_saved_service_photos', {
    method: 'DELETE',
    query: { profile_id: `eq.${profileId}`, photo_id: `eq.${id}` },
  })
  if (!response.ok) {
    console.error('Saved service photo removal failed with status:', response.status)
    throw new HttpError(502, 'The service photo could not be removed from your dashboard.')
  }
  return { saved: false, photoId: id }
}
