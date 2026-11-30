import { Router } from 'express'
import { rateLimit } from '../middleware/rateLimit'
import {
  GeocodeError,
  MAX_QUERY_LENGTH,
  MIN_QUERY_LENGTH,
  geocodeCity,
  normalizeQuery,
} from '../services/geocode'

const router = Router()

router.get('/', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res, next) => {
  const q = normalizeQuery(req.query.q)
  if (!q) {
    res.status(400).json({
      error: `q must be a place name between ${MIN_QUERY_LENGTH} and ${MAX_QUERY_LENGTH} characters`,
    })
    return
  }

  try {
    const places = await geocodeCity(q)
    res.set('Cache-Control', 'public, max-age=3600')
    res.json(places)
  } catch (err) {
    if (err instanceof GeocodeError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    next(err)
  }
})

export default router