import { Router } from 'express'
import { sql } from 'kysely'
import type { SqlBool } from 'kysely'
import { db } from '../db'
import { parseSearchQuery } from '../services/searchParams'

const router = Router()

router.get('/', async (req, res, next) => {
  try {
    const parsed = parseSearchQuery(req.query)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const { q, from, to, maxPrice, location, sort } = parsed.params

    const tsq = sql`websearch_to_tsquery('simple', ${q}::text)`

    const rank = sql<number>`
      ts_rank(concert.search_vector, ${tsq}) +
      ts_rank(venue.search_vector, ${tsq}) +
      coalesce((
        select max(ts_rank(a.search_vector, ${tsq}))
        from concert_artist ca
        join artist a on a.artist_id = ca.artist_id
        where ca.concert_id = concert.concert_id
      ), 0)
    `

    const distance = location
      ? sql<number | null>`
          3958.8 * 2 * asin(sqrt(least(1,
            power(sin(radians((venue.latitude::float8 - ${location.lat}::float8) / 2)), 2) +
            cos(radians(${location.lat}::float8)) * cos(radians(venue.latitude::float8)) *
            power(sin(radians((venue.longitude::float8 - ${location.lng}::float8) / 2)), 2)
          )))
        `
      : sql<number | null>`null::float8`

    let query = db
      .selectFrom('concert')
      .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
      .select([
        'concert.concert_id',
        'concert.title',
        'concert.date',
        'concert.ticket_price',
        'venue.venue_id',
        'venue.name as venue_name',
        'venue.city as venue_city',
        'venue.latitude as venue_latitude',
        'venue.longitude as venue_longitude',
      ])
      .select(distance.as('distance_mi'))

    if (q) {
      query = query.where((eb) =>
        eb.or([
          sql<SqlBool>`concert.search_vector @@ ${tsq}`,
          sql<SqlBool>`venue.search_vector @@ ${tsq}`,
          eb.exists(
            eb
              .selectFrom('concert_artist')
              .innerJoin('artist', 'artist.artist_id', 'concert_artist.artist_id')
              .select('concert_artist.concert_id')
              .whereRef('concert_artist.concert_id', '=', 'concert.concert_id')
              .where(sql<SqlBool>`artist.search_vector @@ ${tsq}`)
          ),
        ])
      )
    }

    if (from) {
      query = query.where(sql<SqlBool>`concert.date >= ${from}::date`)
    }
    if (to) {
      query = query.where(sql<SqlBool>`concert.date < (${to}::date + interval '1 day')`)
    }
    if (maxPrice !== undefined) {
      query = query.where(sql<SqlBool>`concert.ticket_price <= ${maxPrice}::numeric`)
    }
    if (location) {
      query = query.where(
        sql<SqlBool>`venue.latitude is not null and venue.longitude is not null and ${distance} <= ${location.radiusMi}::float8`
      )
    }

    if (sort === 'relevance') {
      query = query.orderBy(sql`(${rank}) desc`).orderBy('concert.date')
    } else if (sort === 'distance') {
      query = query.orderBy(sql`(${distance}) asc`).orderBy('concert.date')
    } else {
      query = query.orderBy('concert.date')
    }

    const results = await query.limit(50).execute()
    res.json(results)
  } catch (err) {
    next(err)
  }
})

export default router