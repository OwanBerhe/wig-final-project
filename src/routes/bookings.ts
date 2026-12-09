import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'
import type { BookingSide, BookingStatus } from '../types/db'

// Bookings between venues and artists (PRD use cases 2 and 3).
//
//   pending  --(other side accepts)-->  accepted  --(venue creates the concert)--> concert_id set
//      |--(other side declines)-->  declined
//      `--(either side cancels)-->  cancelled     (accepted ones too, until a concert exists)
//
// Creating the concert from a booking lives in POST /api/concerts (booking_id).
const router = Router()
router.use(requireAuth)

const MAX_MESSAGE = 1000
const MAX_PAY_TERMS = 100

function bookingQuery() {
  return db
    .selectFrom('booking as b')
    .innerJoin('venue as v', 'v.venue_id', 'b.venue_id')
    .innerJoin('artist as a', 'a.artist_id', 'b.artist_id')
    .leftJoin('concert as c', 'c.concert_id', 'b.concert_id')
    .select([
      'b.booking_id',
      'b.status',
      'b.initiated_by',
      'b.proposed_date',
      'b.pay_terms',
      'b.message',
      'b.created_at',
      'b.updated_at',
      'b.concert_id',
      'c.title as concert_title',
      'v.venue_id',
      'v.name as venue_name',
      'v.city as venue_city',
      'v.owner_id as venue_owner_id',
      'a.artist_id',
      'a.name as artist_name',
      'a.user_id as artist_user_id',
    ])
}

type BookingRow = Awaited<ReturnType<ReturnType<typeof bookingQuery>['executeTakeFirstOrThrow']>>

// Adds what the signed-in user can do with each booking, so the UI doesn't
// have to repeat the rules
function forViewer(b: BookingRow, userId: number) {
  const mySide: BookingSide = b.venue_owner_id === userId ? 'venue' : 'artist'
  const open = b.status === 'pending' || (b.status === 'accepted' && b.concert_id === null)
  return {
    ...b,
    my_side: mySide,
    other_user_id: mySide === 'venue' ? b.artist_user_id : b.venue_owner_id,
    can_respond: b.status === 'pending' && b.initiated_by !== mySide,
    can_cancel: open,
    can_create_concert: mySide === 'venue' && b.status === 'accepted' && b.concert_id === null,
  }
}

// Loads a booking the signed-in user is part of. Sends 404 otherwise.
async function myBooking(req: Request, res: Response) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid booking id' })
    return null
  }
  const b = await bookingQuery().where('b.booking_id', '=', id).executeTakeFirst()
  if (!b || (b.venue_owner_id !== req.user_id && b.artist_user_id !== req.user_id)) {
    res.status(404).json({ error: 'Booking not found' })
    return null
  }
  return b
}

function optionalText(value: unknown, max: number): string | null | 'invalid' {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return 'invalid'
  const v = value.trim()
  return v.length > max ? 'invalid' : v || null
}

// GET /api/bookings: every booking you are part of, as a venue owner or an artist
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const me = req.user_id!
    const rows = await bookingQuery()
      .where((eb) => eb.or([eb('v.owner_id', '=', me), eb('a.user_id', '=', me)]))
      .orderBy('b.updated_at', 'desc')
      .execute()
    res.json(rows.map((b) => forViewer(b, me)))
  } catch (err) {
    next(err)
  }
})

// GET /api/bookings/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const b = await myBooking(req, res)
    if (b) res.json(forViewer(b, req.user_id!))
  } catch (err) {
    next(err)
  }
})

// POST /api/bookings { venue_id, artist_id?, proposed_date?, pay_terms?, message? }
// As the venue's owner: invite artist_id to play there.
// As an artist: ask to play at venue_id (the venue must be open to talent).
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const me = req.user_id!
    const venueId = Number(req.body?.venue_id)
    if (!Number.isInteger(venueId) || venueId < 1) {
      res.status(400).json({ error: 'venue_id is required' })
      return
    }
    const message = optionalText(req.body?.message, MAX_MESSAGE)
    if (message === 'invalid') {
      res.status(400).json({ error: `message must be ${MAX_MESSAGE} characters or fewer` })
      return
    }
    const payTerms = optionalText(req.body?.pay_terms, MAX_PAY_TERMS)
    if (payTerms === 'invalid') {
      res.status(400).json({ error: `pay_terms must be ${MAX_PAY_TERMS} characters or fewer` })
      return
    }
    let proposedDate: Date | null = null
    if (req.body?.proposed_date) {
      proposedDate = new Date(req.body.proposed_date)
      if (Number.isNaN(proposedDate.getTime())) {
        res.status(400).json({ error: 'proposed_date must be a valid date' })
        return
      }
      if (proposedDate.getTime() <= Date.now()) {
        res.status(400).json({ error: 'proposed_date must be in the future' })
        return
      }
    }

    const venue = await db
      .selectFrom('venue')
      .select(['venue_id', 'owner_id', 'open_to_talent'])
      .where('venue_id', '=', venueId)
      .executeTakeFirst()
    if (!venue) {
      res.status(404).json({ error: 'Venue not found' })
      return
    }

    let artistId: number
    let initiatedBy: BookingSide
    if (venue.owner_id === me) {
      // Venue invites an artist
      artistId = Number(req.body?.artist_id)
      if (!Number.isInteger(artistId) || artistId < 1) {
        res.status(400).json({ error: 'artist_id is required to invite an artist' })
        return
      }
      const artist = await db
        .selectFrom('artist')
        .select(['artist_id', 'user_id'])
        .where('artist_id', '=', artistId)
        .executeTakeFirst()
      if (!artist) {
        res.status(404).json({ error: 'Artist not found' })
        return
      }
      if (artist.user_id === me) {
        res.status(400).json({ error: 'You cannot book yourself' })
        return
      }
      initiatedBy = 'venue'
    } else {
      // Artist asks to play
      const artist = await db
        .selectFrom('artist')
        .select('artist_id')
        .where('user_id', '=', me)
        .executeTakeFirst()
      if (!artist) {
        res.status(403).json({ error: 'Create an artist profile before asking to play' })
        return
      }
      if (!venue.open_to_talent) {
        res.status(403).json({ error: 'This venue is not taking requests from artists right now' })
        return
      }
      artistId = artist.artist_id
      initiatedBy = 'artist'
    }

    const { booking_id } = await db
      .insertInto('booking')
      .values({
        venue_id: venueId,
        artist_id: artistId,
        initiated_by: initiatedBy,
        proposed_date: proposedDate,
        pay_terms: payTerms,
        message,
      })
      .returning('booking_id')
      .executeTakeFirstOrThrow()

    const b = await bookingQuery().where('b.booking_id', '=', booking_id).executeTakeFirstOrThrow()
    res.status(201).json(forViewer(b, me))
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      res.status(409).json({ error: 'There is already an open request between this venue and artist' })
      return
    }
    next(err)
  }
})

// PATCH /api/bookings/:id { status: accepted | declined | cancelled }
router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const b = await myBooking(req, res)
    if (!b) return
    const me = req.user_id!
    const view = forViewer(b, me)
    const status = req.body?.status as BookingStatus

    if (status === 'accepted' || status === 'declined') {
      if (!view.can_respond) {
        res.status(403).json({
          error: b.status === 'pending' ? 'Waiting on the other side to answer' : 'This booking is no longer open',
        })
        return
      }
    } else if (status === 'cancelled') {
      if (!view.can_cancel) {
        res.status(409).json({ error: 'This booking can no longer be cancelled' })
        return
      }
    } else {
      res.status(400).json({ error: 'status must be accepted, declined or cancelled' })
      return
    }

    // Only change it if nobody else changed it first (e.g. both sides clicking at once)
    const updated = await db
      .updateTable('booking')
      .set({ status, updated_at: new Date() })
      .where('booking_id', '=', b.booking_id)
      .where('status', '=', b.status)
      .where('concert_id', 'is', null)
      .executeTakeFirst()
    if (Number(updated.numUpdatedRows) === 0) {
      res.status(409).json({ error: 'This booking just changed. Refresh and try again.' })
      return
    }

    const fresh = await bookingQuery().where('b.booking_id', '=', b.booking_id).executeTakeFirstOrThrow()
    res.json(forViewer(fresh, me))
  } catch (err) {
    next(err)
  }
})

export default router
