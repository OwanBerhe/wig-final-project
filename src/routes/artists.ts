import { Router } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'

const router = Router()

router.get('/', async (_req, res) => {
  try {
    const artists = await db.selectFrom('artist').selectAll().execute()
    res.json(artists)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch artists' })
  }
})

router.post('/', requireAuth, async (req, res) => {
  try {
    const { name, bio } = req.body ?? {}
    if (typeof name !== 'string' || !name.trim() || name.length > 100) {
      return res.status(400).json({ error: 'name must be 1-100 characters' })
    }
    const artist = await db
      .insertInto('artist')
      .values({ user_id: req.userId!, name: name.trim(), bio: bio ?? null })
      .returningAll()
      .executeTakeFirstOrThrow()
    res.status(201).json(artist)
  } catch (err: any) {
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'You already have an artist profile' })
    }
    console.error(err)
    res.status(500).json({ error: 'Failed to create artist' })
  }
})

router.put('/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id)
    const row = await db
      .selectFrom('artist')
      .select('user_id')
      .where('artist_id', '=', id)
      .executeTakeFirst()
    if (!row) return res.status(404).json({ error: 'Not found' })
    if (row.user_id !== req.userId) {
      return res.status(403).json({ error: 'Not your artist' })
    }

    const { name, bio } = req.body ?? {}
    if (typeof name !== 'string' || !name.trim() || name.length > 100) {
      return res.status(400).json({ error: 'name must be 1-100 characters' })
    }
    const updated = await db
      .updateTable('artist')
      .set({ name: name.trim(), bio: bio ?? null })
      .where('artist_id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow()
    res.json(updated)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update artist' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id)
    const row = await db
      .selectFrom('artist')
      .select('user_id')
      .where('artist_id', '=', id)
      .executeTakeFirst()
    if (!row) return res.status(404).json({ error: 'Not found' })
    if (row.user_id !== req.userId) {
      return res.status(403).json({ error: 'Not your artist' })
    }
    await db.deleteFrom('artist').where('artist_id', '=', id).execute()
    res.status(204).end()
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete artist' })
  }
})

export default router