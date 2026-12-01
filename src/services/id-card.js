import { createHash } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'

function getCardNumber(profileId) {
  const hash = createHash('sha256').update(profileId).digest()
  return (hash.readUIntBE(0, 6) % (36 ** 6)).toString(36).toUpperCase().padStart(6, '0')
}

async function readDepartmentMemberships(profileId) {
  const response = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'position,department:departments(name)',
      profile_id: `eq.${profileId}`,
      order: 'created_at.asc',
    },
  })

  if (!response.ok) {
    console.error('Supabase ID card department lookup failed with status:', response.status)
    throw new HttpError(502, 'Your department assignments could not be loaded.')
  }

  try {
    const memberships = await response.json()
    return memberships
      .filter((membership) => membership.department?.name)
      .map((membership) => ({
        department: membership.department.name,
        position: membership.position,
      }))
  } catch {
    throw new HttpError(502, 'Your department assignments could not be loaded.')
  }
}

export async function getOwnIdCard(user) {
  const departments = user.role === 'worker'
    ? await readDepartmentMemberships(user.id)
    : []

  return {
    id: user.id,
    cardNumber: getCardNumber(user.id),
    displayName: user.displayName,
    role: user.role,
    avatarUrl: user.avatarUrl,
    membershipSince: user.createdAt,
    departments,
  }
}
