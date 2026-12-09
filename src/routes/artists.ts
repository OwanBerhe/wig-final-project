import { requireAuth } from '../middleware/auth'
import { Router } from 'express'
import { db } from '../db'

const router = Router()

const ARTIST_COLUMNS = ['artist_id', 'user_id', 'name', 'bio'] as const

function parseId(value: string): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

router.get('/', async (_req, res) => {
  try {
    const artists = await db
      .selectFrom('artist')
      .select([...ARTIST_COLUMNS])
      .orderBy('name')
      .execute()
    res.json(artists)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch artists' })
  }
})

router.get('/:id', async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid artist id' })
    return
  }

  try {
    const artist = await db
      .selectFrom('artist')
      .select([...ARTIST_COLUMNS])
      .where('artist_id', '=', id)
      .executeTakeFirst()

    if (!artist) {
      res.status(404).json({ error: 'Artist not found' })
      return
    }

    const concerts = await db
      .selectFrom('concert_artist')
      .innerJoin('concert', 'concert.concert_id', 'concert_artist.concert_id')
      .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
      .select([
        'concert.concert_id',
        'concert.title',
        'concert.date',
        'venue.name as venue_name',
        'venue.city as venue_city',
      ])
      .where('concert_artist.artist_id', '=', id)
      .orderBy('concert.date')
      .execute()

    res.json({ ...artist, concerts })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch artist' })
  }
})

router.post('/', requireAuth, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  const bio = typeof req.body?.bio === 'string' && req.body.bio.trim() ? req.body.bio.trim() : null

  if (!name || name.length > 100) {
    res.status(400).json({ error: 'name is required and must be 100 characters or fewer' })
    return
  }

  try {
    const artist = await db
      .insertInto('artist')
      .values({ user_id: req.user_id!, name, bio })
      .returning([...ARTIST_COLUMNS])
      .executeTakeFirstOrThrow()
    res.status(201).json(artist)
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      res.status(409).json({ error: 'You already have an artist profile' })
      return
    }
    console.error(err)
    res.status(500).json({ error: 'Failed to create artist' })
  }
})

router.put('/:id', requireAuth, async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid artist id' })
    return
  }

  try {
    const existing = await db
      .selectFrom('artist')
      .select(['artist_id', 'user_id'])
      .where('artist_id', '=', id)
      .executeTakeFirst()

    if (!existing) {
      res.status(404).json({ error: 'Artist not found' })
      return
    }
    if (existing.user_id !== req.user_id) {
      res.status(403).json({ error: 'You do not own this artist profile' })
      return
    }

    const updates: { name?: string; bio?: string | null } = {}
    if (req.body?.name !== undefined) {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
      if (!name || name.length > 100) {
        res.status(400).json({ error: 'name is required and must be 100 characters or fewer' })
        return
      }
      updates.name = name
    }
    if (req.body?.bio !== undefined) {
      updates.bio =
        typeof req.body.bio === 'string' && req.body.bio.trim() ? req.body.bio.trim() : null
    }
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Nothing to update' })
      return
    }

    const artist = await db
      .updateTable('artist')
      .set(updates)
      .where('artist_id', '=', id)
      .returning([...ARTIST_COLUMNS])
      .executeTakeFirstOrThrow()
    res.json(artist)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update artist' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid artist id' })
    return
  }

  try {
    const existing = await db
      .selectFrom('artist')
      .select(['artist_id', 'user_id'])
      .where('artist_id', '=', id)
      .executeTakeFirst()

    if (!existing) {
      res.status(404).json({ error: 'Artist not found' })
      return
    }
    if (existing.user_id !== req.user_id) {
      res.status(403).json({ error: 'You do not own this artist profile' })
      return
    }

    await db.deleteFrom('artist').where('artist_id', '=', id).execute()
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete artist' })
  }
})

export default router
