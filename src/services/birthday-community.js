import { HttpError } from '../utils/http.js'
import {
  validateBirthdayComment,
  validateBirthdayReaction,
  birthdayReactionTypes,
} from '../validators/birthday-community.js'
import { supabaseRestRequest } from './supabase.js'
import { dispatchActivityNotification } from './notifications.js'

const MAX_BIRTHDAY_COMMENTS = 200
const commentSelect = [
  'id',
  'celebrant_profile_id',
  'author_profile_id',
  'parent_comment_id',
  'body',
  'created_at',
  'author:user_profiles!birthday_comments_author_profile_id_fkey(id,display_name,avatar_url)',
].join(',')

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Birthday discussion request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid birthday discussion response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

function normalizeProfile(profile) {
  const value = Array.isArray(profile) ? profile[0] : profile
  if (!value) return null
  return {
    id: value.id,
    displayName: value.display_name,
    photoUrl: value.avatar_url || '',
  }
}

function normalizeReactionSummary(summary) {
  const counts = Object.fromEntries(birthdayReactionTypes.map((reaction) => [
    reaction,
    Number(summary?.counts?.[reaction]) || 0,
  ]))
  const total = Number(summary?.total)
  return {
    counts,
    total: Number.isSafeInteger(total) && total >= 0
      ? total
      : Object.values(counts).reduce((sum, count) => sum + count, 0),
    myReaction: birthdayReactionTypes.includes(summary?.myReaction)
      ? summary.myReaction
      : null,
  }
}

function buildCommentTree(rows, reactionSummaries) {
  const comments = rows.map((row) => ({
    id: row.id,
    parentCommentId: row.parent_comment_id,
    content: row.body,
    createdAt: row.created_at,
    author: normalizeProfile(row.author),
    reactions: normalizeReactionSummary(reactionSummaries[row.id]),
    replies: [],
  }))
  const commentsById = new Map(comments.map((comment) => [comment.id, comment]))
  const topLevel = []

  for (const comment of comments) {
    const parent = comment.parentCommentId ? commentsById.get(comment.parentCommentId) : null
    if (parent) parent.replies.push(comment)
    else topLevel.push(comment)
  }

  topLevel.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
  return topLevel
}

async function getActiveCelebrant(celebrantId) {
  const response = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,display_name,avatar_url,role,status',
      id: `eq.${celebrantId}`,
      role: 'in.(member,worker)',
      status: 'eq.active',
      limit: '1',
    },
  })
  const rows = await readRows(response, 'The birthday post could not be loaded.')
  if (!rows[0]) throw new HttpError(404, 'This birthday post is no longer available.')
  return {
    id: rows[0].id,
    displayName: rows[0].display_name,
    photoUrl: rows[0].avatar_url || '',
  }
}

async function getReactionSummaries(celebrantId, commentIds, profileId) {
  const response = await supabaseRestRequest('rpc/birthday_reaction_summary', {
    method: 'POST',
    body: {
      p_celebrant_profile_id: celebrantId,
      p_comment_ids: commentIds,
      p_profile_id: profileId,
    },
  })
  if (!response.ok) {
    console.error('Birthday reaction summary request failed with status:', response.status)
    throw new HttpError(502, 'Birthday reactions could not be loaded.')
  }
  try {
    const summary = await response.json()
    if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
      throw new Error('Invalid birthday reaction summary')
    }
    return summary
  } catch {
    throw new HttpError(502, 'Birthday reactions could not be loaded.')
  }
}

export async function getBirthdayCommunity(celebrantId, profileId) {
  const celebrant = await getActiveCelebrant(celebrantId)
  const commentResponse = await supabaseRestRequest('birthday_comments', {
    query: {
      select: commentSelect,
      celebrant_profile_id: `eq.${celebrantId}`,
      order: 'created_at.desc',
      limit: String(MAX_BIRTHDAY_COMMENTS),
    },
  })
  const newestComments = await readRows(commentResponse, 'Birthday comments could not be loaded.')
  const comments = newestComments.reverse()
  const reactionSummary = await getReactionSummaries(
    celebrantId,
    comments.map((comment) => comment.id),
    profileId,
  )

  return {
    celebrant,
    postReactions: normalizeReactionSummary(reactionSummary.post),
    comments: buildCommentTree(comments, reactionSummary.comments || {}),
    commentsTruncated: newestComments.length === MAX_BIRTHDAY_COMMENTS,
  }
}

export async function listRecentBirthdayComments(profileId) {
  const response = await supabaseRestRequest('birthday_comments', {
    query: {
      select: [
        'id',
        'celebrant_profile_id',
        'author_profile_id',
        'parent_comment_id',
        'body',
        'created_at',
        'author:user_profiles!birthday_comments_author_profile_id_fkey!inner(id,display_name,avatar_url)',
        'celebrant:user_profiles!birthday_comments_celebrant_profile_id_fkey!inner(id,display_name,avatar_url)',
      ].join(','),
      'celebrant.status': 'eq.active',
      'celebrant.role': 'in.(member,worker)',
      order: 'created_at.desc',
      limit: '10',
    },
  })
  const rows = await readRows(response, 'Recent birthday comments could not be loaded.')
  const reactionSummary = await getReactionSummaries(
    null,
    rows.map((row) => row.id),
    profileId,
  )

  return rows.map((row) => ({
    id: row.id,
    celebrantId: row.celebrant_profile_id,
    content: row.body,
    createdAt: row.created_at,
    author: normalizeProfile(row.author),
    celebrant: normalizeProfile(row.celebrant),
    reactions: normalizeReactionSummary(reactionSummary.comments?.[row.id]),
  }))
}

export async function createBirthdayComment(celebrantId, profileId, body) {
  const { content, parentCommentId } = validateBirthdayComment(body)
  await getActiveCelebrant(celebrantId)
  let parentAuthorId = null

  if (parentCommentId) {
    const response = await supabaseRestRequest('birthday_comments', {
      query: {
        select: 'id,parent_comment_id,author_profile_id',
        id: `eq.${parentCommentId}`,
        celebrant_profile_id: `eq.${celebrantId}`,
        limit: '1',
      },
    })
    const parents = await readRows(response, 'The comment you are replying to could not be found.')
    if (!parents[0]) throw new HttpError(404, 'The comment you are replying to could not be found.')
    if (parents[0].parent_comment_id) {
      throw new HttpError(400, 'Replies can be added to a birthday comment, not another reply.')
    }
    parentAuthorId = parents[0].author_profile_id
  }

  const response = await supabaseRestRequest('birthday_comments', {
    method: 'POST',
    query: { select: 'id,created_at' },
    body: {
      celebrant_profile_id: celebrantId,
      author_profile_id: profileId,
      parent_comment_id: parentCommentId,
      body: content,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your birthday comment could not be saved.')
  if (!rows[0]) throw new HttpError(502, 'Your birthday comment could not be saved.')
  const isReply = Boolean(parentCommentId)
  await dispatchActivityNotification(
    [celebrantId, ...(parentAuthorId ? [parentAuthorId] : [])],
    {
      actorId: profileId,
      type: isReply ? 'birthday_reply' : 'birthday_comment',
      message: isReply
        ? 'Someone replied to your birthday comment.'
        : 'Someone commented on your birthday post.',
      title: isReply ? 'New birthday reply' : 'New birthday comment',
      body: isReply
        ? 'Someone replied to your birthday comment.'
        : 'Someone commented on your birthday post.',
      tag: `birthday-comment-${rows[0].id}`,
    },
  )
  return { id: rows[0].id, createdAt: rows[0].created_at }
}

async function upsertReaction(table, query, values, reaction) {
  const response = await supabaseRestRequest(table, {
    method: 'POST',
    query: { ...query, select: 'reaction' },
    body: { ...values, reaction },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Your reaction could not be saved.')
  if (!rows[0]) throw new HttpError(502, 'Your reaction could not be saved.')
  return { reaction: rows[0].reaction }
}

export async function setBirthdayPostReaction(celebrantId, profileId, body) {
  const reaction = validateBirthdayReaction(body)
  await getActiveCelebrant(celebrantId)
  return upsertReaction(
    'birthday_post_reactions',
    {
      on_conflict: 'celebrant_profile_id,profile_id',
    },
    { celebrant_profile_id: celebrantId, profile_id: profileId },
    reaction,
  )
}

export async function removeBirthdayPostReaction(celebrantId, profileId) {
  await getActiveCelebrant(celebrantId)
  const response = await supabaseRestRequest('birthday_post_reactions', {
    method: 'DELETE',
    query: {
      celebrant_profile_id: `eq.${celebrantId}`,
      profile_id: `eq.${profileId}`,
    },
  })
  if (!response.ok) {
    console.error('Birthday post reaction removal failed with status:', response.status)
    throw new HttpError(502, 'Your reaction could not be removed.')
  }
  return { reaction: null }
}

async function getBirthdayComment(celebrantId, commentId) {
  const response = await supabaseRestRequest('birthday_comments', {
    query: {
      select: 'id',
      id: `eq.${commentId}`,
      celebrant_profile_id: `eq.${celebrantId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, 'The birthday comment could not be found.')
  if (!rows[0]) throw new HttpError(404, 'The birthday comment could not be found.')
}

export async function setBirthdayCommentReaction(celebrantId, commentId, profileId, body) {
  const reaction = validateBirthdayReaction(body)
  await getBirthdayComment(celebrantId, commentId)
  return upsertReaction(
    'birthday_comment_reactions',
    {
      on_conflict: 'comment_id,profile_id',
    },
    {
      comment_id: commentId,
      celebrant_profile_id: celebrantId,
      profile_id: profileId,
    },
    reaction,
  )
}

export async function removeBirthdayCommentReaction(celebrantId, commentId, profileId) {
  await getBirthdayComment(celebrantId, commentId)
  const response = await supabaseRestRequest('birthday_comment_reactions', {
    method: 'DELETE',
    query: {
      comment_id: `eq.${commentId}`,
      celebrant_profile_id: `eq.${celebrantId}`,
      profile_id: `eq.${profileId}`,
    },
  })
  if (!response.ok) {
    console.error('Birthday comment reaction removal failed with status:', response.status)
    throw new HttpError(502, 'Your reaction could not be removed.')
  }
  return { reaction: null }
}
