import { Router } from 'express'
import { db } from '../db'
import { optionalAuth, requireAuth } from '../middleware/auth'
import { followedConcert } from '../services/follows'

const router = Router()

function concertQuery() {
  return db
    .selectFrom('concert')
    .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
    .select([
      'concert.concert_id',
      'concert.venue_id',
      'concert.title',
      'concert.date',
      'concert.ticket_price',
      'venue.name as venue_name',
      'venue.city as venue_city',
    ])
}

const MAX_ARTISTS = 50

// Reads the optional artist_ids list from a request body.
// Returns undefined when it wasn't sent, or an error message when it is invalid.
async function parseArtistIds(raw: unknown): Promise<number[] | undefined | string> {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) return 'artist_ids must be a list of artist ids'
  const ids = [...new Set(raw.map(Number))]
  if (ids.some((id) => !Number.isInteger(id) || id < 1)) {
    return 'artist_ids must be a list of artist ids'
  }
  if (ids.length > MAX_ARTISTS) return `A concert can have at most ${MAX_ARTISTS} artists`
  if (ids.length === 0) return ids

  const found = await db
    .selectFrom('artist')
    .select('artist_id')
    .where('artist_id', 'in', ids)
    .execute()
  if (found.length !== ids.length) return 'One or more artists do not exist'
  return ids
}

// GET /api/concerts?following=1  With following=1 (signed in), only concerts
// at venues you follow or featuring artists you follow.
router.get('/', optionalAuth, async (req, res) => {
  let query = concertQuery()
  if (req.query.following === '1' && req.user_id) {
    query = query.where(followedConcert(req.user_id, 'concert.concert_id', 'concert.venue_id'))
  }
  const concerts = await query.orderBy('concert.date', 'asc').execute()
  res.json(concerts)
})

// GET /:id lives in concerts-detail.ts (it also returns the artists and venue owner)

router.post('/', requireAuth, async (req, res) => {
  const venue_id = Number(req.body?.venue_id)
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  const date = new Date(req.body?.date)
  const ticket_price =
    req.body?.ticket_price === undefined || req.body?.ticket_price === ''
      ? 0
      : Number(req.body.ticket_price)

  if (!Number.isInteger(venue_id) || venue_id < 1) {
    res.status(400).json({ error: 'venue_id must be a positive whole number' })
    return
  }
  if (!title || title.length > 150) {
    res.status(400).json({ error: 'title is required and must be 150 characters or fewer' })
    return
  }
  if (!req.body?.date || Number.isNaN(date.getTime())) {
    res.status(400).json({ error: 'date is required and must be a valid date' })
    return
  }
  if (!Number.isFinite(ticket_price) || ticket_price < 0) {
    res.status(400).json({ error: 'ticket_price must be a number that is 0 or more' })
    return
  }
  let artistIds = await parseArtistIds(req.body?.artist_ids)
  if (typeof artistIds === 'string') {
    res.status(400).json({ error: artistIds })
    return
  }

  // Optional: the accepted booking this concert comes from. Its artist is
  // added to the lineup and the booking is linked to the new concert.
  let bookingId: number | null = null
  if (req.body?.booking_id !== undefined && req.body?.booking_id !== null) {
    bookingId = Number(req.body.booking_id)
    const booking = Number.isInteger(bookingId)
      ? await db
          .selectFrom('booking')
          .select(['venue_id', 'artist_id', 'status', 'concert_id'])
          .where('booking_id', '=', bookingId)
          .executeTakeFirst()
      : undefined
    if (!booking || booking.venue_id !== venue_id) {
      res.status(400).json({ error: 'booking_id must be a booking for this venue' })
      return
    }
    if (booking.status !== 'accepted' || booking.concert_id !== null) {
      res.status(409).json({ error: 'Only an accepted booking without a concert can be scheduled' })
      return
    }
    if (!artistIds?.includes(booking.artist_id)) artistIds = [...(artistIds ?? []), booking.artist_id]
  }

  const venue = await db
    .selectFrom('venue')
    .select(['venue_id', 'owner_id'])
    .where('venue_id', '=', venue_id)
    .executeTakeFirst()

  if (!venue) {
    res.status(404).json({ error: 'Venue not found' })
    return
  }
  if (venue.owner_id !== req.user_id) {
    res.status(403).json({ error: 'You do not own this venue' })
    return
  }

  const lineup = artistIds ?? []
  // Thrown inside the transaction to roll it back (returning would commit)
  const alreadyScheduled = new Error('booking already scheduled')
  let concert
  try {
    concert = await db.transaction().execute(async (trx) => {
      const created = await trx
        .insertInto('concert')
        .values({ venue_id, title, date, ticket_price })
        .returning(['concert_id', 'venue_id', 'title', 'date', 'ticket_price'])
        .executeTakeFirstOrThrow()

      if (lineup.length) {
        await trx
          .insertInto('concert_artist')
          .values(lineup.map((artist_id) => ({ concert_id: created.concert_id, artist_id })))
          .execute()
      }

      if (bookingId !== null) {
        // Re-checked here so two tabs can't schedule the same booking twice
        const linked = await trx
          .updateTable('booking')
          .set({ concert_id: created.concert_id, updated_at: new Date() })
          .where('booking_id', '=', bookingId)
          .where('status', '=', 'accepted')
          .where('concert_id', 'is', null)
          .executeTakeFirst()
        if (Number(linked.numUpdatedRows) === 0) throw alreadyScheduled
      }
      return created
    })
  } catch (err) {
    if (err !== alreadyScheduled) throw err
    res.status(409).json({ error: 'This booking was just scheduled. Refresh and try again.' })
    return
  }

  res.status(201).json({ ...concert, artist_ids: lineup })
})

router.put('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid concert id' })
    return
  }

  const existing = await db
    .selectFrom('concert')
    .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
    .select(['concert.concert_id', 'venue.owner_id'])
    .where('concert.concert_id', '=', id)
    .executeTakeFirst()

  if (!existing) {
    res.status(404).json({ error: 'Concert not found' })
    return
  }
  if (existing.owner_id !== req.user_id) {
    res.status(403).json({ error: 'You do not own this venue' })
    return
  }

  const updates: { title?: string; date?: Date; ticket_price?: number } = {}

  if (req.body?.title !== undefined) {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
    if (!title || title.length > 150) {
      res.status(400).json({ error: 'title is required and must be 150 characters or fewer' })
      return
    }
    updates.title = title
  }
  if (req.body?.date !== undefined) {
    const date = new Date(req.body.date)
    if (!req.body.date || Number.isNaN(date.getTime())) {
      res.status(400).json({ error: 'date must be a valid date' })
      return
    }
    updates.date = date
  }
  if (req.body?.ticket_price !== undefined) {
    const ticket_price = req.body.ticket_price === '' ? 0 : Number(req.body.ticket_price)
    if (!Number.isFinite(ticket_price) || ticket_price < 0) {
      res.status(400).json({ error: 'ticket_price must be a number that is 0 or more' })
      return
    }
    updates.ticket_price = ticket_price
  }

  // When sent, artist_ids replaces the concert's whole lineup ([] clears it)
  const artistIds = await parseArtistIds(req.body?.artist_ids)
  if (typeof artistIds === 'string') {
    res.status(400).json({ error: artistIds })
    return
  }

  if (Object.keys(updates).length === 0 && artistIds === undefined) {
    res.status(400).json({ error: 'Nothing to update' })
    return
  }

  const concert = await db.transaction().execute(async (trx) => {
    if (Object.keys(updates).length > 0) {
      await trx.updateTable('concert').set(updates).where('concert_id', '=', id).execute()
    }
    if (artistIds !== undefined) {
      await trx.deleteFrom('concert_artist').where('concert_id', '=', id).execute()
      if (artistIds.length) {
        await trx
          .insertInto('concert_artist')
          .values(artistIds.map((artist_id) => ({ concert_id: id, artist_id })))
          .execute()
      }
    }
    return trx
      .selectFrom('concert')
      .select(['concert_id', 'venue_id', 'title', 'date', 'ticket_price'])
      .where('concert_id', '=', id)
      .executeTakeFirstOrThrow()
  })

  const lineup = await db
    .selectFrom('concert_artist')
    .select('artist_id')
    .where('concert_id', '=', id)
    .execute()

  res.json({ ...concert, artist_ids: lineup.map((a) => a.artist_id) })
})

router.delete('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid concert id' })
    return
  }

  const existing = await db
    .selectFrom('concert')
    .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
    .select(['concert.concert_id', 'venue.owner_id'])
    .where('concert.concert_id', '=', id)
    .executeTakeFirst()

  if (!existing) {
    res.status(404).json({ error: 'Concert not found' })
    return
  }
  if (existing.owner_id !== req.user_id) {
    res.status(403).json({ error: 'You do not own this venue' })
    return
  }

  await db.deleteFrom('concert').where('concert_id', '=', id).execute()
  res.json({ success: true })
})

export default router