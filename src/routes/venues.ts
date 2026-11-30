import { Router } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'

const router = Router()

router.get('/', async (_req, res) => {
  try {
    const venues = await db.selectFrom('venue').selectAll().execute()
    res.json(venues)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch venues' })
  }
})

function validate(body: any) {
  const { name, address, city } = body ?? {}
  for (const [k, v] of Object.entries({ name, address, city })) {
    if (typeof v !== 'string' || !v.trim()) return `${k} is required`
  }
  return null
}

router.post('/', requireAuth, async (req, res) => {
  try {
    const problem = validate(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { name, address, city, open_to_talent, latitude, longitude } = req.body
    const venue = await db
      .insertInto('venue')
      .values({
        owner_id: req.userId!,
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        open_to_talent: Boolean(open_to_talent),
        latitude: latitude ?? null,
        longitude: longitude ?? null,
      })
      .returningAll()
      .executeTakeFirstOrThrow()
    res.status(201).json(venue)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to create venue' })
  }
})

router.put('/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id)
    const row = await db
      .selectFrom('venue')
      .select('owner_id')
      .where('venue_id', '=', id)
      .executeTakeFirst()
    if (!row) return res.status(404).json({ error: 'Not found' })
    if (row.owner_id !== req.userId) {
      return res.status(403).json({ error: 'Not your venue' })
    }
    const problem = validate(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { name, address, city, open_to_talent, latitude, longitude } = req.body
    const updated = await db
      .updateTable('venue')
      .set({
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        open_to_talent: Boolean(open_to_talent),
        latitude: latitude ?? null,
        longitude: longitude ?? null,
      })
      .where('venue_id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow()
    res.json(updated)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update venue' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id)
    const row = await db
      .selectFrom('venue')
      .select('owner_id')
      .where('venue_id', '=', id)
      .executeTakeFirst()
    if (!row) return res.status(404).json({ error: 'Not found' })
    if (row.owner_id !== req.userId) {
      return res.status(403).json({ error: 'Not your venue' })
    }
    await db.deleteFrom('venue').where('venue_id', '=', id).execute()
    res.status(204).end()
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete venue' })
  }
})

export default router