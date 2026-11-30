import { Router } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { jsonArrayFrom } from 'kysely/helpers/postgres'
import { db } from '../db'
import { optionalAuth, requireAuth } from '../middleware/auth'
import { concertExists } from '../services/liveChat'

// Ratings, tickets, posts and comments for a concert. All use tables from the
// original ERD (rating, ticket, post, comment), no schema changes.
// Mounted at /api/concerts (concert routes) and /api/posts (comment routes).
export const concertSocialRouter = Router()
export const postsRouter = Router()

const MAX_TEXT = 2000

function cleanText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  return text && text.length <= MAX_TEXT ? text : null
}

// Parses :id and checks the concert exists. Sends the error response and
// returns null if not.
async function concertParam(req: Request, res: Response): Promise<number | null> {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid concert id' })
    return null
  }
  if (!(await concertExists(id))) {
    res.status(404).json({ error: 'Concert not found' })
    return null
  }
  return id
}

// Rating average/count, tickets sold, and (if signed in) your own rating and ticket
async function socialSummary(concertId: number, userId: number | undefined) {
  const rating = await db
    .selectFrom('rating')
    .select((eb) => [eb.fn.avg<string | null>('stars').as('average'), eb.fn.countAll<string>().as('count')])
    .where('concert_id', '=', concertId)
    .executeTakeFirstOrThrow()

  const tickets = await db
    .selectFrom('ticket')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('concert_id', '=', concertId)
    .executeTakeFirstOrThrow()

  let myRating: number | null = null
  let hasTicket = false
  if (userId) {
    const mine = await db
      .selectFrom('rating')
      .select('stars')
      .where('concert_id', '=', concertId)
      .where('user_id', '=', userId)
      .executeTakeFirst()
    myRating = mine?.stars ?? null

    const ticket = await db
      .selectFrom('ticket')
      .select('ticket_id')
      .where('concert_id', '=', concertId)
      .where('user_id', '=', userId)
      .executeTakeFirst()
    hasTicket = !!ticket
  }

  return {
    rating_average: rating.average === null ? null : Math.round(Number(rating.average) * 10) / 10,
    rating_count: Number(rating.count),
    my_rating: myRating,
    tickets_sold: Number(tickets.count),
    has_ticket: hasTicket,
  }
}

// GET /api/concerts/:id/social
concertSocialRouter.get('/:id/social', optionalAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    res.json(await socialSummary(id, req.user_id))
  } catch (err) {
    next(err)
  }
})

// PUT /api/concerts/:id/rating { stars: 1-5 }. One rating per user; sending again updates it.
concertSocialRouter.put('/:id/rating', requireAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    const stars = Number(req.body?.stars)
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      res.status(400).json({ error: 'stars must be a whole number from 1 to 5' })
      return
    }

    await db
      .insertInto('rating')
      .values({ user_id: req.user_id!, concert_id: id, stars })
      .onConflict((oc) => oc.columns(['user_id', 'concert_id']).doUpdateSet({ stars }))
      .execute()

    res.json(await socialSummary(id, req.user_id))
  } catch (err) {
    next(err)
  }
})

// DELETE /api/concerts/:id/rating
concertSocialRouter.delete('/:id/rating', requireAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    await db
      .deleteFrom('rating')
      .where('concert_id', '=', id)
      .where('user_id', '=', req.user_id!)
      .execute()
    res.json(await socialSummary(id, req.user_id))
  } catch (err) {
    next(err)
  }
})

// POST /api/concerts/:id/ticket. One ticket per user per concert (no payment step).
concertSocialRouter.post('/:id/ticket', requireAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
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
    res.status(201).json(await socialSummary(id, req.user_id))
  } catch (err) {
    next(err)
  }
})

// DELETE /api/concerts/:id/ticket
concertSocialRouter.delete('/:id/ticket', requireAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    await db
      .deleteFrom('ticket')
      .where('concert_id', '=', id)
      .where('user_id', '=', req.user_id!)
      .execute()
    res.json(await socialSummary(id, req.user_id))
  } catch (err) {
    next(err)
  }
})

function postQuery() {
  return db
    .selectFrom('post as p')
    .innerJoin('users as u', 'u.user_id', 'p.author_id')
    .select((eb) => [
      'p.post_id',
      'p.concert_id',
      'p.author_id',
      'u.username as author_username',
      'p.body',
      'p.created_at',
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
concertSocialRouter.get('/:id/posts', async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    res.json(await postQuery().where('p.concert_id', '=', id).orderBy('p.post_id', 'desc').execute())
  } catch (err) {
    next(err)
  }
})

// POST /api/concerts/:id/posts { body }
concertSocialRouter.post('/:id/posts', requireAuth, async (req, res, next) => {
  try {
    const id = await concertParam(req, res)
    if (id === null) return
    const body = cleanText(req.body?.body)
    if (!body) {
      res.status(400).json({ error: `Post must be 1 to ${MAX_TEXT} characters` })
      return
    }
    const { post_id } = await db
      .insertInto('post')
      .values({ concert_id: id, author_id: req.user_id!, body })
      .returning('post_id')
      .executeTakeFirstOrThrow()
    res.status(201).json(await postQuery().where('p.post_id', '=', post_id).executeTakeFirstOrThrow())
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

    // Replies must point at a comment on the same post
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
