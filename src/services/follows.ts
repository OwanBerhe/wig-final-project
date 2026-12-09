import { sql } from 'kysely'
import type { NextFunction, Request, Response } from 'express'
import { db } from '../db'

// People follow venues and artists (not other users). The discovery page
// shows concerts and posts from the venues and artists you follow.

export type FollowKind = 'venue' | 'artist'

export type FollowSummary = { follower_count: number; is_following: boolean }

export async function followSummary(kind: FollowKind, id: number, userId?: number): Promise<FollowSummary> {
  const count =
    kind === 'venue'
      ? await db
          .selectFrom('venue_follow')
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .where('venue_id', '=', id)
          .executeTakeFirstOrThrow()
      : await db
          .selectFrom('artist_follow')
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .where('artist_id', '=', id)
          .executeTakeFirstOrThrow()

  let isFollowing = false
  if (userId) {
    const row =
      kind === 'venue'
        ? await db
            .selectFrom('venue_follow')
            .select('user_id')
            .where('venue_id', '=', id)
            .where('user_id', '=', userId)
            .executeTakeFirst()
        : await db
            .selectFrom('artist_follow')
            .select('user_id')
            .where('artist_id', '=', id)
            .where('user_id', '=', userId)
            .executeTakeFirst()
    isFollowing = !!row
  }
  return { follower_count: Number(count.n), is_following: isFollowing }
}

// Express handler for PUT (follow) and DELETE (unfollow) /:id/follow.
// Use after requireAuth.
export function followHandler(kind: FollowKind, follow: boolean) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id)
      if (!Number.isInteger(id) || id < 1) {
        res.status(400).json({ error: `Invalid ${kind} id` })
        return
      }
      const me = req.user_id!

      if (kind === 'venue') {
        const venue = await db.selectFrom('venue').select('owner_id').where('venue_id', '=', id).executeTakeFirst()
        if (!venue) {
          res.status(404).json({ error: 'Venue not found' })
          return
        }
        if (follow && venue.owner_id === me) {
          res.status(400).json({ error: "You can't follow your own venue" })
          return
        }
        if (follow) {
          await db
            .insertInto('venue_follow')
            .values({ user_id: me, venue_id: id })
            .onConflict((oc) => oc.doNothing())
            .execute()
        } else {
          await db.deleteFrom('venue_follow').where('user_id', '=', me).where('venue_id', '=', id).execute()
        }
      } else {
        const artist = await db.selectFrom('artist').select('user_id').where('artist_id', '=', id).executeTakeFirst()
        if (!artist) {
          res.status(404).json({ error: 'Artist not found' })
          return
        }
        if (follow && artist.user_id === me) {
          res.status(400).json({ error: "You can't follow yourself" })
          return
        }
        if (follow) {
          await db
            .insertInto('artist_follow')
            .values({ user_id: me, artist_id: id })
            .onConflict((oc) => oc.doNothing())
            .execute()
        } else {
          await db.deleteFrom('artist_follow').where('user_id', '=', me).where('artist_id', '=', id).execute()
        }
      }

      res.json(await followSummary(kind, id, me))
    } catch (err) {
      next(err)
    }
  }
}

// SQL condition: the concert is at a venue the user follows, or features an
// artist they follow. Pass the SQL names of the concert's id and venue id
// columns as the query aliases them (e.g. 'concert.concert_id').
export function followedConcert(userId: number, concertIdRef: string, venueIdRef: string) {
  return sql<boolean>`(
    exists (
      select 1 from venue_follow vf
      where vf.user_id = ${userId} and vf.venue_id = ${sql.ref(venueIdRef)}
    )
    or exists (
      select 1 from concert_artist ca
      join artist_follow af on af.artist_id = ca.artist_id
      where af.user_id = ${userId} and ca.concert_id = ${sql.ref(concertIdRef)}
    )
  )`
}

// How many venues and artists the user follows in total
export async function followingCount(userId: number) {
  const { rows } = await sql<{ n: string }>`
    select (select count(*) from venue_follow where user_id = ${userId})
         + (select count(*) from artist_follow where user_id = ${userId}) as n
  `.execute(db)
  return Number(rows[0].n)
}
