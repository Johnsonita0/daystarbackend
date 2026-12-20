import { HttpError } from '../utils/http.js'
import { validateUuid } from '../validators/admin.js'
import { supabaseRestRequest } from './supabase.js'
import { dispatchActivityNotification } from './notifications.js'
import { isAdminRole } from '../utils/roles.js'

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Community request failed with status:', response.status)
    throw new HttpError(response.status >= 400 && response.status < 500 ? response.status : 502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid community response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

async function getRoom(roomId) {
  const validRoomId = validateUuid(roomId, 'Community room ID')
  const response = await supabaseRestRequest('community_rooms', {
    query: {
      select: 'id,name,kind,department_id',
      id: `eq.${validRoomId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, 'The community room could not be loaded.')
  if (!rows[0]) throw new HttpError(404, 'That community room could not be found.')
  return rows[0]
}

async function getRoomMembership(roomId, profileId) {
  const response = await supabaseRestRequest('community_room_memberships', {
    query: {
      select: 'room_id,profile_id',
      room_id: `eq.${roomId}`,
      profile_id: `eq.${profileId}`,
      limit: '1',
    },
  })
  return (await readRows(response, 'The community room access could not be checked.'))[0] || null
}

async function getDepartmentMembership(departmentId, profileId) {
  const response = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'position',
      department_id: `eq.${departmentId}`,
      profile_id: `eq.${profileId}`,
      limit: '1',
    },
  })
  return (await readRows(response, 'The department room access could not be checked.'))[0] || null
}

async function requireRoomAccess(room, actor) {
  if (isAdminRole(actor.role)) return null
  const membership = room.kind === 'department'
    ? await getDepartmentMembership(room.department_id, actor.id)
    : await getRoomMembership(room.id, actor.id)
  if (!membership) throw new HttpError(403, 'You are not a member of this community room.')
  return membership
}

function mapMessage(message) {
  return {
    id: message.id,
    body: message.body,
    createdAt: message.created_at,
    author: {
      id: message.author?.id,
      displayName: message.author?.display_name || 'Daystar member',
      avatarUrl: message.author?.avatar_url || null,
      role: message.author?.role || 'member',
    },
  }
}

export async function listCommunityRooms(actor) {
  const roomsResponse = await supabaseRestRequest('community_rooms', {
    query: {
      select: 'id,name,kind,department_id',
      order: 'kind.asc,name.asc',
    },
  })
  const rooms = await readRows(roomsResponse, 'Community rooms could not be loaded.')
  if (isAdminRole(actor.role)) {
    return rooms.map((room) => ({
      id: room.id,
      name: room.name,
      kind: room.kind,
      departmentId: room.department_id,
    }))
  }

  const [roomMembershipResponse, departmentMembershipResponse] = await Promise.all([
    supabaseRestRequest('community_room_memberships', {
      query: {
        select: 'room_id',
        profile_id: `eq.${actor.id}`,
      },
    }),
    supabaseRestRequest('department_memberships', {
      query: {
        select: 'department_id,position',
        profile_id: `eq.${actor.id}`,
      },
    }),
  ])
  const [roomMemberships, departmentMemberships] = await Promise.all([
    readRows(roomMembershipResponse, 'Your community rooms could not be loaded.'),
    readRows(departmentMembershipResponse, 'Your department rooms could not be loaded.'),
  ])
  const availableRoomIds = new Set(roomMemberships.map((membership) => membership.room_id))
  const departmentPositions = new Map(
    departmentMemberships.map((membership) => [membership.department_id, membership.position]),
  )
  return rooms
    .filter((room) => room.kind === 'department'
      ? departmentPositions.has(room.department_id)
      : availableRoomIds.has(room.id))
    .map((room) => ({
      id: room.id,
      name: room.name,
      kind: room.kind,
      departmentId: room.department_id,
      ...(room.kind === 'department' ? { position: departmentPositions.get(room.department_id) } : {}),
    }))
}

export async function listCommunityRoomMembers(roomId, { limit = '50', offset = '0' } = {}) {
  const validRoomId = validateUuid(roomId, 'Community room ID')
  const parsedLimit = Number(limit)
  const parsedOffset = Number(offset)
  if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    throw new HttpError(400, 'Member page size must be between 1 and 100.')
  }
  if (!Number.isSafeInteger(parsedOffset) || parsedOffset < 0 || parsedOffset > 1_000_000) {
    throw new HttpError(400, 'Member page offset is invalid.')
  }

  const room = await getRoom(validRoomId)
  if (room.kind === 'department') {
    throw new HttpError(409, 'Department room access follows department membership.')
  }
  const response = await supabaseRestRequest('community_room_memberships', {
    query: {
      select: 'profile:user_profiles!community_room_memberships_profile_id_fkey(id,display_name,email,role)',
      room_id: `eq.${room.id}`,
      order: 'profile_id.asc',
      limit: String(parsedLimit),
      offset: String(parsedOffset),
    },
    prefer: 'count=exact',
  })
  const rows = await readRows(response, 'Community room members could not be loaded.')
  const contentRange = response.headers.get('content-range') || ''
  const total = Number(contentRange.split('/').pop())
  if (!Number.isSafeInteger(total) || total < 0) {
    console.error('Community member response had an invalid content range.')
    throw new HttpError(502, 'Community room members could not be loaded.')
  }
  return {
    members: rows.map((row) => row.profile).filter(Boolean),
    total,
  }
}

export async function listCommunityMessages(roomId, actor) {
  const room = await getRoom(roomId)
  await requireRoomAccess(room, actor)
  const response = await supabaseRestRequest('community_messages', {
    query: {
      select: 'id,body,created_at,author:user_profiles!community_messages_author_profile_id_fkey(id,display_name,avatar_url,role)',
      room_id: `eq.${room.id}`,
      order: 'created_at.desc',
      limit: '100',
    },
  })
  return (await readRows(response, 'Community messages could not be loaded.'))
    .reverse()
    .map(mapMessage)
}

export async function createCommunityMessage(roomId, body, actor) {
  const room = await getRoom(roomId)
  await requireRoomAccess(room, actor)
  if (typeof body !== 'string' || body.trim().length < 1 || body.trim().length > 2000) {
    throw new HttpError(400, 'Messages must contain between 1 and 2,000 characters.')
  }
  const response = await supabaseRestRequest('community_messages', {
    method: 'POST',
    query: {
      select: 'id,body,created_at,author:user_profiles!community_messages_author_profile_id_fkey(id,display_name,avatar_url,role)',
    },
    body: {
      room_id: room.id,
      author_profile_id: actor.id,
      body: body.trim(),
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your message could not be sent.')
  if (!rows[0]) throw new HttpError(502, 'Your message could not be sent.')
  try {
    const membershipResource = room.kind === 'department'
      ? 'department_memberships'
      : 'community_room_memberships'
    const membershipQuery = room.kind === 'department'
      ? { select: 'profile_id', department_id: `eq.${room.department_id}` }
      : { select: 'profile_id', room_id: `eq.${room.id}` }
    const membershipResponse = await supabaseRestRequest(membershipResource, { query: membershipQuery })
    const memberships = await readRows(membershipResponse, 'Community notification recipients could not be loaded.')
    const senderName = rows[0].author?.display_name || 'a Daystar member'
    await dispatchActivityNotification(
      memberships.map(({ profile_id }) => profile_id).filter((profileId) => profileId !== actor.id),
      {
        actorId: actor.id,
        type: 'community_message',
        message: `New message in ${room.name} from ${senderName}.`,
        title: `New message in ${room.name}`,
        body: `A new message was posted by ${senderName}.`,
        tag: `community-${room.id}`,
      },
    )
  } catch (error) {
    console.error('Community message notifications could not be dispatched:', error)
  }
  return mapMessage(rows[0])
}

export async function removeCommunityMessage(roomId, messageId, actor) {
  const room = await getRoom(roomId)
  const membership = await requireRoomAccess(room, actor)
  if (!isAdminRole(actor.role) && !(room.kind === 'department' && ['head', 'senior_pastor'].includes(membership?.position))) {
    throw new HttpError(403, 'Only an administrator or department head can remove messages in this room.')
  }
  const validMessageId = validateUuid(messageId, 'Message ID')
  const response = await supabaseRestRequest('community_messages', {
    method: 'DELETE',
    query: {
      id: `eq.${validMessageId}`,
      room_id: `eq.${room.id}`,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The community message could not be removed.')
  if (!rows.length) throw new HttpError(404, 'That community message could not be found.')
  return { removed: true }
}

export async function updateCommunityRoomMember(roomId, profileId, shouldAdd, actorId) {
  const room = await getRoom(roomId)
  if (room.kind === 'department') {
    throw new HttpError(409, 'Department room access follows department membership.')
  }
  const validProfileId = validateUuid(profileId, 'Member ID')
  const profileResponse = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,status',
      id: `eq.${validProfileId}`,
      limit: '1',
    },
  })
  const profiles = await readRows(profileResponse, 'The selected member could not be checked.')
  if (!profiles[0]) throw new HttpError(404, 'That member could not be found.')
  if (profiles[0].status !== 'active') throw new HttpError(409, 'Only active members can join a community room.')

  if (shouldAdd) {
    const response = await supabaseRestRequest('community_room_memberships', {
      method: 'POST',
      query: { on_conflict: 'room_id,profile_id' },
      body: {
        room_id: room.id,
        profile_id: validProfileId,
        added_by: actorId,
      },
      prefer: 'resolution=merge-duplicates,return=representation',
    })
    const rows = await readRows(response, 'The member could not be added to this room.')
    return { membership: rows[0] }
  }

  const response = await supabaseRestRequest('community_room_memberships', {
    method: 'DELETE',
    query: {
      room_id: `eq.${room.id}`,
      profile_id: `eq.${validProfileId}`,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The member could not be removed from this room.')
  if (!rows.length) throw new HttpError(404, 'That member is not assigned to this room.')
  return { removed: true }
}
