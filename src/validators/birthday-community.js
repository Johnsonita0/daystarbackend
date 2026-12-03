import { HttpError } from '../utils/http.js'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const birthdayReactionTypes = ['like', 'love', 'celebrate', 'laugh', 'support', 'wow']

export function validateBirthdayComment(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Enter a birthday comment.')
  }

  if (typeof body.content !== 'string') {
    throw new HttpError(400, 'Enter a birthday comment.')
  }
  const content = body.content.trim()
  if (!content || content.length > 2000) {
    throw new HttpError(400, 'Birthday comments must be between 1 and 2000 characters.')
  }

  const parentCommentId = body.parentCommentId ?? null
  if (parentCommentId !== null && (
    typeof parentCommentId !== 'string' || !uuidPattern.test(parentCommentId)
  )) {
    throw new HttpError(400, 'The reply target is invalid.')
  }

  return { content, parentCommentId }
}

export function validateBirthdayReaction(body) {
  if (!birthdayReactionTypes.includes(body?.reaction)) {
    throw new HttpError(400, 'Choose a supported birthday reaction.')
  }
  return body.reaction
}
