import { optionalAuth, requireAuth, requireRole } from '../middleware/auth'
import { followHandler, followSummary } from '../services/follows'
import { Router } from 'express'
import { db } from '../db'

const router = Router()

const VENUE_COLUMNS = [
  'venue_id',
  'owner_id',
  'name',
  'address',
  'city',
  'open_to_talent',
  'latitude',
  'longitude',
] as const

type Coord = number | null | 'invalid' | undefined

function parseId(value: string): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

function coord(value: unknown, min: number, max: number): Coord {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= min && n <= max ? n : 'invalid'
}

function requiredText(value: unknown, max: number): string | null {
  const v = typeof value === 'string' ? value.trim() : ''
  return v && v.length <= max ? v : null
}

router.get('/', async (_req, res) => {
  try {
    const venues = await db
      .selectFrom('venue')
      .select([...VENUE_COLUMNS])
      .orderBy('name')
      .execute()
    res.json(venues)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch venues' })
  }
})

router.get('/:id', optionalAuth, async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid venue id' })
    return
  }

  try {
    const venue = await db
      .selectFrom('venue')
      .select([...VENUE_COLUMNS])
      .where('venue_id', '=', id)
      .executeTakeFirst()

    if (!venue) {
      res.status(404).json({ error: 'Venue not found' })
      return
    }

    const concerts = await db
      .selectFrom('concert')
      .select(['concert_id', 'title', 'date', 'ticket_price'])
      .where('venue_id', '=', id)
      .orderBy('date')
      .execute()

    res.json({ ...venue, concerts, ...(await followSummary('venue', id, req.user_id)) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch venue' })
  }
})

router.post('/', requireAuth, requireRole('venue_owner'), async (req, res) => {
  const name = requiredText(req.body?.name, 100)
  const address = requiredText(req.body?.address, 255)
  const city = requiredText(req.body?.city, 100)
  const latitude = coord(req.body?.latitude, -90, 90)
  const longitude = coord(req.body?.longitude, -180, 180)

  if (!name || !address || !city) {
    res.status(400).json({
      error: 'name, address and city are required (max 100, 255 and 100 characters)',
    })
    return
  }
  if (latitude === 'invalid' || longitude === 'invalid') {
    res.status(400).json({
      error: 'latitude must be between -90 and 90 and longitude between -180 and 180',
    })
    return
  }
  if ((latitude == null) !== (longitude == null)) {
    res.status(400).json({ error: 'latitude and longitude must be provided together' })
    return
  }

  try {
    const venue = await db
      .insertInto('venue')
      .values({
        owner_id: req.user_id!,
        name,
        address,
        city,
        open_to_talent: req.body?.open_to_talent === true,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
      })
      .returning([...VENUE_COLUMNS])
      .executeTakeFirstOrThrow()
    res.status(201).json(venue)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to create venue' })
  }
})

router.put('/:id', requireAuth, async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid venue id' })
    return
  }

  try {
    const existing = await db
      .selectFrom('venue')
      .select(['venue_id', 'owner_id'])
      .where('venue_id', '=', id)
      .executeTakeFirst()

    if (!existing) {
      res.status(404).json({ error: 'Venue not found' })
      return
    }
    if (existing.owner_id !== req.user_id) {
      res.status(403).json({ error: 'You do not own this venue' })
      return
    }

    const updates: {
      name?: string
      address?: string
      city?: string
      open_to_talent?: boolean
      latitude?: number | null
      longitude?: number | null
    } = {}

    const fields = [
      ['name', 100],
      ['address', 255],
      ['city', 100],
    ] as const
    for (const [field, max] of fields) {
      if (req.body?.[field] === undefined) continue
      const value = requiredText(req.body[field], max)
      if (!value) {
        res.status(400).json({ error: `${field} is required and must be ${max} characters or fewer` })
        return
      }
      updates[field] = value
    }

    if (req.body?.open_to_talent !== undefined) {
      updates.open_to_talent = req.body.open_to_talent === true
    }

    const latitude = coord(req.body?.latitude, -90, 90)
    const longitude = coord(req.body?.longitude, -180, 180)
    if (latitude === 'invalid' || longitude === 'invalid') {
      res.status(400).json({
        error: 'latitude must be between -90 and 90 and longitude between -180 and 180',
      })
      return
    }
    if (latitude !== undefined || longitude !== undefined) {
      if ((latitude == null) !== (longitude == null)) {
        res.status(400).json({ error: 'latitude and longitude must be provided together' })
        return
      }
      updates.latitude = latitude ?? null
      updates.longitude = longitude ?? null
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Nothing to update' })
      return
    }

    const venue = await db
      .updateTable('venue')
      .set(updates)
      .where('venue_id', '=', id)
      .returning([...VENUE_COLUMNS])
      .executeTakeFirstOrThrow()
    res.json(venue)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update venue' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid venue id' })
    return
  }

  try {
    const existing = await db
      .selectFrom('venue')
      .select(['venue_id', 'owner_id'])
      .where('venue_id', '=', id)
      .executeTakeFirst()

    if (!existing) {
      res.status(404).json({ error: 'Venue not found' })
      return
    }
    if (existing.owner_id !== req.user_id) {
      res.status(403).json({ error: 'You do not own this venue' })
      return
    }

    await db.deleteFrom('venue').where('venue_id', '=', id).execute()
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete venue' })
  }
})

// PUT /api/venues/:id/follow and DELETE /api/venues/:id/follow
router.put('/:id/follow', requireAuth, followHandler('venue', true))
router.delete('/:id/follow', requireAuth, followHandler('venue', false))

export default router