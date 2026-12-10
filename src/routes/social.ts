import { Router } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { jsonArrayFrom, jsonObjectFrom } from 'kysely/helpers/postgres'
import { db } from '../db'
import { optionalAuth, requireAuth } from '../middleware/auth'
import { hasLiveChatPass, isLiveWindow } from '../services/liveChat'
import { followedConcert } from '../services/follows'
import { MAX_POST_IMAGE_BYTES, deleteIfUnused, uploadUrl } from '../services/uploads'
import type { PostReactionType, WigStatusValue } from '../types/db'


export const concertSocialRouter = Router()
export const postsRouter = Router()

const MAX_TEXT = 2000

function cleanText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  return text && text.length <= MAX_TEXT ? text : null
}

type ConcertRef = { id: number; date: Date }


async function concertParam(req: Request, res: Response): Promise<ConcertRef | null> {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid concert id' })
    return null
  }
  const concert = await db
    .selectFrom('concert')
    .select('date')
    .where('concert_id', '=', id)
    .executeTakeFirst()
  if (!concert) {
    res.status(404).json({ error: 'Concert not found' })
    return null
  }
  return { id, date: concert.date }
}


function hasStarted(concert: ConcertRef) {
  return concert.date.getTime() <= Date.now()
}

async function userHasTicket(concertId: number, userId: number) {
  const ticket = await db
    .selectFrom('ticket')
    .select('ticket_id')
    .where('concert_id', '=', concertId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  return !!ticket
}


async function socialSummary(concert: ConcertRef, userId: number | undefined) {
  const concertId = concert.id
  const rating = await db
    .selectFrom('rating as r')
    .innerJoin('ticket as t', (join) =>
      join.onRef('t.concert_id', '=', 'r.concert_id').onRef('t.user_id', '=', 'r.user_id')
    )
    .select((eb) => [eb.fn.avg<string | null>('r.stars').as('average'), eb.fn.countAll<string>().as('count')])
    .where('r.concert_id', '=', concertId)
    .executeTakeFirstOrThrow()

  const tickets = await db
    .selectFrom('ticket')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('concert_id', '=', concertId)
    .executeTakeFirstOrThrow()

  const statusRows = await db
    .selectFrom('wig_status')
    .select((eb) => ['status', eb.fn.countAll<string>().as('count')])
    .where('concert_id', '=', concertId)
    .groupBy('status')
    .execute()
  const statusCounts: Record<WigStatusValue, number> = { going: 0, maybe: 0, not_going: 0 }
  for (const row of statusRows) statusCounts[row.status] = Number(row.count)

  let myRating: number | null = null
  let myStatus: WigStatusValue | null = null
  let hasTicket = false
  let hasChatPass = false
  if (userId) {
    const mine = await db
      .selectFrom('rating')
      .select('stars')
      .where('concert_id', '=', concertId)
      .where('user_id', '=', userId)
      .executeTakeFirst()
    myRating = mine?.stars ?? null
    const status = await db
      .selectFrom('wig_status')
      .select('status')
      .where('concert_id', '=', concertId)
      .where('user_id', '=', userId)
      .executeTakeFirst()
    myStatus = status?.status ?? null
    hasTicket = await userHasTicket(concertId, userId)
    hasChatPass = await hasLiveChatPass(concertId, userId)
  }

  const started = hasStarted(concert)
  const liveOpen = isLiveWindow(concert.date)
  return {
    rating_average: rating.average === null ? null : Math.round(Number(rating.average) * 10) / 10,
    rating_count: Number(rating.count),
    my_rating: myRating,
    tickets_sold: Number(tickets.count),
    has_ticket: hasTicket,
    has_started: started,
    can_rate: hasTicket && started,
    // WIG? status: who says they're going, maybe, or not going
    status_counts: statusCounts,
    my_status: myStatus,
    // Live chat: open around show time, readable with a ticket (or as owner/performer)
    live_chat_open: liveOpen,
    can_read_live_chat: hasChatPass,
    can_live_chat: hasChatPass && liveOpen,
    // Photos on posts: same people, once the show has started
    can_add_photo: hasChatPass && started,
  }
}

// GET /api/concerts/:id/social
concertSocialRouter.get('/:id/social', optionalAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// PUT /api/concerts/:id/rating { stars: 1-5 }. One rating per user; sending again updates it
concertSocialRouter.put('/:id/rating', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const stars = Number(req.body?.stars)
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      res.status(400).json({ error: 'stars must be a whole number from 1 to 5' })
      return
    }
    if (!hasStarted(concert)) {
      res.status(403).json({ error: 'You can rate this concert once it has started' })
      return
    }
    if (!(await userHasTicket(concert.id, req.user_id!))) {
      res.status(403).json({ error: 'Only people with a ticket can rate this concert' })
      return
    }

    await db
      .insertInto('rating')
      .values({ user_id: req.user_id!, concert_id: concert.id, stars })
      .onConflict((oc) => oc.columns(['user_id', 'concert_id']).doUpdateSet({ stars }))
      .execute()

    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// DELETE /api/concerts/:id/rating
concertSocialRouter.delete('/:id/rating', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const id = concert.id
    await db
      .deleteFrom('rating')
      .where('concert_id', '=', id)
      .where('user_id', '=', req.user_id!)
      .execute()
    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// POST /api/concerts/:id/ticket. One ticket per user per concert (no payment step).
concertSocialRouter.post('/:id/ticket', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const id = concert.id
    if (hasStarted(concert)) {
      res.status(409).json({ error: 'Tickets are no longer available for this concert' })
      return
    }
    const inserted = await db
      .insertInto('ticket')
      .values({ concert_id: id, user_id: req.user_id! })
      .onConflict((oc) => oc.columns(['concert_id', 'user_id']).doNothing())
      .returning('ticket_id')
      .executeTakeFirst()
    if (!inserted) {
      res.status(409).json({ error: 'You already have a ticket for this concert' })
      return
    }
    res.status(201).json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// DELETE /api/concerts/:id/ticket
concertSocialRouter.delete('/:id/ticket', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const id = concert.id
    if (hasStarted(concert)) {
      res.status(409).json({ error: 'Tickets cannot be cancelled after the concert has started' })
      return
    }
    await db
      .deleteFrom('ticket')
      .where('concert_id', '=', id)
      .where('user_id', '=', req.user_id!)
      .execute()
    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

const WIG_STATUSES: WigStatusValue[] = ['going', 'maybe', 'not_going']

// PUT /api/concerts/:id/status { status: going | maybe | not_going }
// The WIG? status. One per user; sending again changes it. Locked once the show starts.
concertSocialRouter.put('/:id/status', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const status = req.body?.status as WigStatusValue
    if (!WIG_STATUSES.includes(status)) {
      res.status(400).json({ error: `status must be one of: ${WIG_STATUSES.join(', ')}` })
      return
    }
    if (hasStarted(concert)) {
      res.status(409).json({ error: 'This show has already started' })
      return
    }
    await db
      .insertInto('wig_status')
      .values({ user_id: req.user_id!, concert_id: concert.id, status })
      .onConflict((oc) => oc.columns(['user_id', 'concert_id']).doUpdateSet({ status }))
      .execute()
    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// DELETE /api/concerts/:id/status
concertSocialRouter.delete('/:id/status', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    await db
      .deleteFrom('wig_status')
      .where('concert_id', '=', concert.id)
      .where('user_id', '=', req.user_id!)
      .execute()
    res.json(await socialSummary(concert, req.user_id))
  } catch (err) {
    next(err)
  }
})

// ---------- Post reactions (like / dislike) ----------

type ReactionSummary = { likes: number; dislikes: number; my_reaction: PostReactionType | null }

async function reactionSummaries(postIds: number[], userId: number | undefined) {
  const result = new Map<number, ReactionSummary>()
  for (const id of postIds) result.set(id, { likes: 0, dislikes: 0, my_reaction: null })
  if (postIds.length === 0) return result

  const counts = await db
    .selectFrom('post_reaction')
    .select((eb) => ['post_id', 'type', eb.fn.countAll<string>().as('count')])
    .where('post_id', 'in', postIds)
    .groupBy(['post_id', 'type'])
    .execute()
  for (const row of counts) {
    const summary = result.get(row.post_id)!
    if (row.type === 'like') summary.likes = Number(row.count)
    else summary.dislikes = Number(row.count)
  }

  if (userId) {
    const mine = await db
      .selectFrom('post_reaction')
      .select(['post_id', 'type'])
      .where('post_id', 'in', postIds)
      .where('user_id', '=', userId)
      .execute()
    for (const row of mine) result.get(row.post_id)!.my_reaction = row.type
  }
  return result
}

// Shapes posts for the client: adds likes, dislikes and my_reaction, and
// turns the photo's and the author's picture upload ids into URLs
async function postsForClient<
  T extends { post_id: number; image_upload_id: number | null; author_avatar_upload_id: number | null },
>(posts: T[], userId: number | undefined) {
  const summaries = await reactionSummaries(posts.map((p) => p.post_id), userId)
  return posts.map(({ image_upload_id, author_avatar_upload_id, ...p }) => ({
    ...p,
    image_url: uploadUrl(image_upload_id),
    author_avatar_url: uploadUrl(author_avatar_upload_id),
    ...summaries.get(p.post_id)!,
  }))
}

// Photos can be added by people who were there (ticket holders, the venue
// owner and the lineup), once the show has started
async function canAddPhoto(concert: ConcertRef, userId: number) {
  return hasStarted(concert) && (await hasLiveChatPass(concert.id, userId))
}

function postQuery() {
  return db
    .selectFrom('post as p')
    .innerJoin('users as u', 'u.user_id', 'p.author_id')
    .select((eb) => [
      'p.post_id',
      'p.concert_id',
      'p.author_id',
      'u.username as author_username',
      'u.avatar_upload_id as author_avatar_upload_id',
      'p.body',
      'p.created_at',
      'p.image_upload_id',
      jsonArrayFrom(
        eb
          .selectFrom('comment as c')
          .innerJoin('users as cu', 'cu.user_id', 'c.user_id')
          .select([
            'c.comment_id',
            'c.post_id',
            'c.user_id',
            'cu.username',
            'c.parent_comment_id',
            'c.body',
            'c.created_at',
          ])
          .whereRef('c.post_id', '=', 'p.post_id')
          .orderBy('c.comment_id')
      ).as('comments'),
    ])
}

// GET /api/concerts/:id/posts: newest first, each with its comments oldest first
concertSocialRouter.get('/:id/posts', optionalAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const id = concert.id
    const posts = await postQuery().where('p.concert_id', '=', id).orderBy('p.post_id', 'desc').execute()
    res.json(await postsForClient(posts, req.user_id))
  } catch (err) {
    next(err)
  }
})

// POST /api/concerts/:id/posts { body }
concertSocialRouter.post('/:id/posts', requireAuth, async (req, res, next) => {
  try {
    const concert = await concertParam(req, res)
    if (concert === null) return
    const id = concert.id
    const me = req.user_id!

    // Optional photo; the post body becomes its caption
    let imageId: number | null = null
    if (req.body?.image_upload_id != null) {
      imageId = Number(req.body.image_upload_id)
      if (!(await canAddPhoto(concert, me))) {
        res.status(403).json({ error: 'Photos can be added by people who were at the show, once it starts' })
        return
      }
      const image = Number.isInteger(imageId)
        ? await db
            .selectFrom('upload')
            .select('size_bytes')
            .where('upload_id', '=', imageId)
            .where('owner_id', '=', me)
            .where('kind', '=', 'image')
            .executeTakeFirst()
        : undefined
      if (!image) {
        res.status(400).json({ error: 'That photo is no longer available. Please choose it again.' })
        return
      }
      if (image.size_bytes > MAX_POST_IMAGE_BYTES) {
        res.status(413).json({ error: `Post photos must be ${MAX_POST_IMAGE_BYTES / 1024} KB or smaller` })
        return
      }
    }

    // Text is required, unless there's a photo (then the caption is optional)
    const raw = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
    const body = imageId !== null && raw === '' ? '' : cleanText(raw)
    if (body === null) {
      res.status(400).json({ error: `Post must be 1 to ${MAX_TEXT} characters` })
      return
    }

    let post_id: number
    try {
      ;({ post_id } = await db
        .insertInto('post')
        .values({ concert_id: id, author_id: me, body, image_upload_id: imageId })
        .returning('post_id')
        .executeTakeFirstOrThrow())
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        res.status(409).json({ error: 'That photo is already on another post' })
        return
      }
      throw err
    }
    const post = await postQuery().where('p.post_id', '=', post_id).executeTakeFirstOrThrow()
    const [shaped] = await postsForClient([post], me)
    res.status(201).json(shaped)
  } catch (err) {
    next(err)
  }
})

// DELETE /api/posts/:id  The author can delete their post, and the venue owner
// can remove posts from their concert's page. Its photo is deleted with it.
postsRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const postId = Number(req.params.id)
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid post id' })
      return
    }
    const post = await db
      .selectFrom('post as p')
      .innerJoin('concert as c', 'c.concert_id', 'p.concert_id')
      .innerJoin('venue as v', 'v.venue_id', 'c.venue_id')
      .select(['p.post_id', 'p.author_id', 'p.image_upload_id', 'v.owner_id'])
      .where('p.post_id', '=', postId)
      .executeTakeFirst()
    if (!post) {
      res.status(404).json({ error: 'Post not found' })
      return
    }
    if (post.author_id !== req.user_id && post.owner_id !== req.user_id) {
      res.status(403).json({ error: 'You can only delete your own posts' })
      return
    }
    await db.deleteFrom('post').where('post_id', '=', postId).execute()
    await deleteIfUnused(post.image_upload_id)
    res.json({ success: true })
  } catch (err) {
    next(err)
  }
})

// GET /api/posts?limit=20&following=1: the newest posts across all concerts, for
// the home feed. following=1 (signed in) keeps posts about venues/artists you follow.
postsRouter.get('/', optionalAuth, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50)
    const rows = await db
      .selectFrom('post as p')
      .innerJoin('users as u', 'u.user_id', 'p.author_id')
      .innerJoin('concert as c', 'c.concert_id', 'p.concert_id')
      .innerJoin('venue as v', 'v.venue_id', 'c.venue_id')
      .select((eb) => [
        'p.post_id',
        'p.body',
        'p.created_at',
        'p.image_upload_id',
        'p.author_id',
        'u.username as author_username',
      'u.avatar_upload_id as author_avatar_upload_id',
        'c.concert_id',
        'c.title as concert_title',
        'v.venue_id',
        'v.name as venue_name',
        eb
          .selectFrom('comment as cm')
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('cm.post_id', '=', 'p.post_id')
          .as('comment_count'),
        jsonObjectFrom(
          eb
            .selectFrom('comment as cm')
            .innerJoin('users as cu', 'cu.user_id', 'cm.user_id')
            .select(['cm.comment_id', 'cu.username', 'cm.body'])
            .whereRef('cm.post_id', '=', 'p.post_id')
            .orderBy('cm.comment_id', 'desc')
            .limit(1)
        ).as('latest_comment'),
        eb
          .selectFrom('rating as r')
          .innerJoin('ticket as t', (join) =>
            join.onRef('t.concert_id', '=', 'r.concert_id').onRef('t.user_id', '=', 'r.user_id')
          )
          .select((e) => e.fn.avg<string | null>('r.stars').as('avg'))
          .whereRef('r.concert_id', '=', 'c.concert_id')
          .as('rating_average'),
        eb
          .selectFrom('rating as r')
          .innerJoin('ticket as t', (join) =>
            join.onRef('t.concert_id', '=', 'r.concert_id').onRef('t.user_id', '=', 'r.user_id')
          )
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('r.concert_id', '=', 'c.concert_id')
          .as('rating_count'),
      ])
      .$if(req.query.following === '1' && !!req.user_id, (qb) =>
        qb.where(followedConcert(req.user_id!, 'c.concert_id', 'c.venue_id'))
      )
      .orderBy('p.post_id', 'desc')
      .limit(limit)
      .execute()

    res.json(
      await postsForClient(
        rows.map((r) => ({
          ...r,
          comment_count: Number(r.comment_count ?? 0),
          rating_average:
            r.rating_average === null ? null : Math.round(Number(r.rating_average) * 10) / 10,
          rating_count: Number(r.rating_count ?? 0),
        })),
        req.user_id
      )
    )
  } catch (err) {
    next(err)
  }
})

async function postExists(postId: number) {
  const post = await db.selectFrom('post').select('post_id').where('post_id', '=', postId).executeTakeFirst()
  return !!post
}

// PUT /api/posts/:id/reaction { type: like | dislike }. One per user; sending again switches it.
postsRouter.put('/:id/reaction', requireAuth, async (req, res, next) => {
  try {
    const postId = Number(req.params.id)
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid post id' })
      return
    }
    const type = req.body?.type as PostReactionType
    if (type !== 'like' && type !== 'dislike') {
      res.status(400).json({ error: 'type must be like or dislike' })
      return
    }
    if (!(await postExists(postId))) {
      res.status(404).json({ error: 'Post not found' })
      return
    }
    await db
      .insertInto('post_reaction')
      .values({ user_id: req.user_id!, post_id: postId, type })
      .onConflict((oc) => oc.columns(['user_id', 'post_id']).doUpdateSet({ type }))
      .execute()
    const summary = (await reactionSummaries([postId], req.user_id)).get(postId)!
    res.json({ post_id: postId, ...summary })
  } catch (err) {
    next(err)
  }
})

// DELETE /api/posts/:id/reaction
postsRouter.delete('/:id/reaction', requireAuth, async (req, res, next) => {
  try {
    const postId = Number(req.params.id)
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid post id' })
      return
    }
    if (!(await postExists(postId))) {
      res.status(404).json({ error: 'Post not found' })
      return
    }
    await db
      .deleteFrom('post_reaction')
      .where('post_id', '=', postId)
      .where('user_id', '=', req.user_id!)
      .execute()
    const summary = (await reactionSummaries([postId], req.user_id)).get(postId)!
    res.json({ post_id: postId, ...summary })
  } catch (err) {
    next(err)
  }
})

// POST /api/posts/:id/comments { body, parent_comment_id? }
postsRouter.post('/:id/comments', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const postId = Number(req.params.id)
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid post id' })
      return
    }
    const post = await db.selectFrom('post').select('post_id').where('post_id', '=', postId).executeTakeFirst()
    if (!post) {
      res.status(404).json({ error: 'Post not found' })
      return
    }

    const body = cleanText(req.body?.body)
    if (!body) {
      res.status(400).json({ error: `Comment must be 1 to ${MAX_TEXT} characters` })
      return
    }

    let parentId: number | null = null
    if (req.body?.parent_comment_id != null) {
      parentId = Number(req.body.parent_comment_id)
      const parent = Number.isInteger(parentId)
        ? await db
            .selectFrom('comment')
            .select('comment_id')
            .where('comment_id', '=', parentId)
            .where('post_id', '=', postId)
            .executeTakeFirst()
        : undefined
      if (!parent) {
        res.status(400).json({ error: 'parent_comment_id must be a comment on this post' })
        return
      }
    }

    const { comment_id } = await db
      .insertInto('comment')
      .values({ post_id: postId, user_id: req.user_id!, parent_comment_id: parentId, body })
      .returning('comment_id')
      .executeTakeFirstOrThrow()

    const comment = await db
      .selectFrom('comment as c')
      .innerJoin('users as cu', 'cu.user_id', 'c.user_id')
      .select(['c.comment_id', 'c.post_id', 'c.user_id', 'cu.username', 'c.parent_comment_id', 'c.body', 'c.created_at'])
      .where('c.comment_id', '=', comment_id)
      .executeTakeFirstOrThrow()

    res.status(201).json(comment)
  } catch (err) {
    next(err)
  }
})
