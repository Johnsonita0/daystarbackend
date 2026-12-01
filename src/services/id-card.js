import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'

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
    displayName: user.displayName,
    role: user.role,
    workerId: user.workerId,
    avatarUrl: user.avatarUrl,
    departments,
  }
}
