import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createBirthdayComment,
  getBirthdayCommunity,
  listRecentBirthdayComments,
  setBirthdayPostReaction,
} from '../src/services/birthday-community.js'
import { HttpError } from '../src/utils/http.js'
import {
  validateBirthdayComment,
  validateBirthdayReaction,
} from '../src/validators/birthday-community.js'

const celebrantId = '98b0e2b2-ec59-45f2-a728-94883a058013'
const authorId = '7f84731c-46c9-4c54-9f35-74e3523b4854'
const commentId = 'c0d8c1d9-4d31-4c61-a0cc-48d3b3d19f90'
const replyId = 'd111a8ac-f770-4534-b037-96f6c574e570'

function configureSupabase(t, fetchImplementation) {
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  t.mock.method(globalThis, 'fetch', fetchImplementation)
  t.after(() => {
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  })
}

test('birthday comment validation trims content and accepts only valid reply IDs', () => {
  assert.deepEqual(validateBirthdayComment({
    content: '  Happy birthday!  ',
    parentCommentId: commentId,
  }), {
    content: 'Happy birthday!',
    parentCommentId: commentId,
  })
  assert.throws(() => validateBirthdayComment({ content: '  ' }), HttpError)
  assert.throws(() => validateBirthdayComment({ content: 'x'.repeat(2001) }), HttpError)
  assert.throws(() => validateBirthdayComment({ content: 'Reply', parentCommentId: 'not-a-uuid' }), HttpError)
  assert.equal(validateBirthdayReaction({ reaction: 'love' }), 'love')
  assert.throws(() => validateBirthdayReaction({ reaction: 'unlisted' }), HttpError)
})

test('birthday community aggregates high-volume reactions in the database', async (t) => {
  configureSupabase(t, async (input, init = {}) => {
    const url = new URL(String(input))
    const resource = url.pathname.split('/').pop()
    if (resource === 'user_profiles') {
      return Response.json([{
        id: celebrantId,
        display_name: 'Celebrant',
        avatar_url: 'https://images.example/celebrant.jpg',
        role: 'member',
        status: 'active',
      }])
    }
    if (resource === 'birthday_comments') {
      return Response.json([
        {
          id: replyId,
          celebrant_profile_id: celebrantId,
          parent_comment_id: commentId,
          body: 'Thank you!',
          created_at: '2026-03-01T10:01:00.000Z',
          author: { id: celebrantId, display_name: 'Celebrant', avatar_url: null },
        },
        {
          id: commentId,
          celebrant_profile_id: celebrantId,
          parent_comment_id: null,
          body: 'Happy birthday!',
          created_at: '2026-03-01T10:00:00.000Z',
          author: { id: authorId, display_name: 'Friend', avatar_url: null },
        },
      ])
    }
    if (resource === 'birthday_reaction_summary') {
      assert.deepEqual(JSON.parse(init.body), {
        p_celebrant_profile_id: celebrantId,
        p_comment_ids: [commentId, replyId],
        p_profile_id: authorId,
      })
      return Response.json({
        post: {
          counts: { love: 15_000 },
          total: 15_000,
          myReaction: 'love',
        },
        comments: {
          [commentId]: {
            counts: { like: 1, love: 1 },
            total: 2,
            myReaction: 'like',
          },
        },
      })
    }
    throw new Error(`Unexpected Supabase resource: ${resource}`)
  })

  const community = await getBirthdayCommunity(celebrantId, authorId)
  assert.equal(community.celebrant.displayName, 'Celebrant')
  assert.equal(community.postReactions.myReaction, 'love')
  assert.equal(community.postReactions.total, 15_000)
  assert.equal(community.postReactions.counts.love, 15_000)
  assert.equal(community.comments.length, 1)
  assert.equal(community.comments[0].author.displayName, 'Friend')
  assert.equal(community.comments[0].reactions.counts.like, 1)
  assert.equal(community.comments[0].reactions.counts.love, 1)
  assert.equal(community.comments[0].reactions.myReaction, 'like')
  assert.equal(community.comments[0].replies[0].reactions.total, 0)
  assert.equal(community.comments[0].replies[0].content, 'Thank you!')
})

test('recent birthday comments request reaction summaries for only the returned comments', async (t) => {
  configureSupabase(t, async (input, init = {}) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/birthday_comments')) {
      return Response.json([{
        id: commentId,
        celebrant_profile_id: celebrantId,
        parent_comment_id: null,
        body: 'Happy birthday!',
        created_at: '2026-03-01T10:00:00.000Z',
        author: { id: authorId, display_name: 'Friend', avatar_url: null },
        celebrant: { id: celebrantId, display_name: 'Celebrant', avatar_url: null },
      }])
    }
    if (url.pathname.endsWith('/rpc/birthday_reaction_summary')) {
      assert.deepEqual(JSON.parse(init.body), {
        p_celebrant_profile_id: null,
        p_comment_ids: [commentId],
        p_profile_id: authorId,
      })
      return Response.json({
        comments: {
          [commentId]: { counts: { support: 15_000 }, total: 15_000, myReaction: 'support' },
        },
      })
    }
    throw new Error(`Unexpected Supabase resource: ${url.pathname}`)
  })

  const [comment] = await listRecentBirthdayComments(authorId)
  assert.equal(comment.reactions.total, 15_000)
  assert.equal(comment.reactions.myReaction, 'support')
})

test('birthday comments always use the authenticated author and reaction upserts avoid query-body leakage', async (t) => {
  const requests = []
  configureSupabase(t, async (input, init = {}) => {
    const url = new URL(String(input))
    requests.push({ url, init })
    if (url.pathname.endsWith('/user_profiles')) {
      return Response.json([{
        id: celebrantId,
        display_name: 'Celebrant',
        avatar_url: null,
        role: 'member',
        status: 'active',
      }])
    }
    if (url.pathname.endsWith('/birthday_comments') && init.method === 'POST') {
      return Response.json([{
        id: commentId,
        created_at: '2026-03-01T10:00:00.000Z',
      }])
    }
    if (url.pathname.endsWith('/birthday_post_reactions') && init.method === 'POST') {
      return Response.json([{ reaction: 'celebrate' }])
    }
    throw new Error(`Unexpected request: ${url.pathname} ${init.method}`)
  })

  await createBirthdayComment(celebrantId, authorId, {
    content: 'Happy birthday!',
    author_profile_id: celebrantId,
  })
  const commentWrite = requests.find(({ url, init }) => (
    url.pathname.endsWith('/birthday_comments') && init.method === 'POST'
  ))
  assert.deepEqual(JSON.parse(commentWrite.init.body), {
    celebrant_profile_id: celebrantId,
    author_profile_id: authorId,
    parent_comment_id: null,
    body: 'Happy birthday!',
  })

  await setBirthdayPostReaction(celebrantId, authorId, { reaction: 'celebrate' })
  const reactionWrite = requests.find(({ url, init }) => (
    url.pathname.endsWith('/birthday_post_reactions') && init.method === 'POST'
  ))
  assert.equal(reactionWrite.url.searchParams.get('on_conflict'), 'celebrant_profile_id,profile_id')
  assert.equal(reactionWrite.url.searchParams.has('body'), false)
  assert.deepEqual(JSON.parse(reactionWrite.init.body), {
    celebrant_profile_id: celebrantId,
    profile_id: authorId,
    reaction: 'celebrate',
  })
})
