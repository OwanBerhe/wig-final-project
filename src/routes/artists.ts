import { optionalAuth, requireAuth, requireRole } from '../middleware/auth'
import { followHandler, followSummary } from '../services/follows'
import { Router } from 'express'
import type { Request, Response } from 'express'
import { db } from '../db'
import type { ActType } from '../types/db'
import { ownsUpload, uploadUrl } from '../services/uploads'

const router = Router()

const ARTIST_COLUMNS = ['artist_id', 'user_id', 'name', 'bio', 'genre', 'act_type'] as const

export const LINK_PLATFORMS = [
  'spotify',
  'apple_music',
  'bandcamp',
  'soundcloud',
  'youtube',
  'instagram',
  'tiktok',
  'website',
] as const
const MAX_LINKS = 8
const MAX_TRACKS = 10
const ACT_TYPES: ActType[] = ['solo', 'band']

type LinkInput = { platform: string; url: string }

function parseId(value: string): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

function optionalText(value: unknown, max: number): string | null | 'invalid' {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') return 'invalid'
  const v = value.trim()
  if (v.length > max) return 'invalid'
  return v || null
}

// Only real http(s) links, so a link can't run script (javascript:) when clicked
function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text || text.length > 500) return null
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname.includes('.')) return null
    return url.toString()
  } catch {
    return null
  }
}

function parseLinks(raw: unknown): LinkInput[] | string {
  if (!Array.isArray(raw)) return 'links must be a list'
  if (raw.length > MAX_LINKS) return `You can add at most ${MAX_LINKS} links`
  const links: LinkInput[] = []
  for (const item of raw) {
    const platform = (item as { platform?: unknown })?.platform
    if (typeof platform !== 'string' || !(LINK_PLATFORMS as readonly string[]).includes(platform)) {
      return `Each link needs a platform: ${LINK_PLATFORMS.join(', ')}`
    }
    const url = cleanUrl((item as { url?: unknown })?.url)
    if (!url) return `"${String((item as { url?: unknown })?.url ?? '')}" is not a valid web address`
    links.push({ platform, url })
  }
  return links
}

// Reads the editable artist fields. Returns an error message, or the values
// that were sent (missing fields are left out so PUT only changes what you send).
function parseArtistBody(body: Record<string, unknown>, requireName: boolean) {
  const out: {
    name?: string
    bio?: string | null
    genre?: string | null
    act_type?: ActType | null
    links?: LinkInput[]
  } = {}

  if (body.name !== undefined || requireName) {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) return 'name is required and must be 100 characters or fewer'
    out.name = name
  }
  if (body.bio !== undefined) {
    const bio = optionalText(body.bio, 2000)
    if (bio === 'invalid') return 'bio must be 2000 characters or fewer'
    out.bio = bio
  }
  if (body.genre !== undefined) {
    const genre = optionalText(body.genre, 60)
    if (genre === 'invalid') return 'genre must be 60 characters or fewer'
    out.genre = genre
  }
  if (body.act_type !== undefined) {
    if (body.act_type !== null && body.act_type !== '' && !ACT_TYPES.includes(body.act_type as ActType)) {
      return 'act_type must be solo or band'
    }
    out.act_type = body.act_type ? (body.act_type as ActType) : null
  }
  if (body.links !== undefined) {
    const links = parseLinks(body.links)
    if (typeof links === 'string') return links
    out.links = links
  }
  return out
}

// Loads the artist and checks the signed-in user owns it. Sends the error
// response and returns null otherwise.
async function ownedArtist(req: Request, res: Response) {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid artist id' })
    return null
  }
  const artist = await db
    .selectFrom('artist')
    .select(['artist_id', 'user_id'])
    .where('artist_id', '=', id)
    .executeTakeFirst()
  if (!artist) {
    res.status(404).json({ error: 'Artist not found' })
    return null
  }
  if (artist.user_id !== req.user_id) {
    res.status(403).json({ error: 'You do not own this artist profile' })
    return null
  }
  return artist
}

async function replaceLinks(artistId: number, links: LinkInput[]) {
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom('artist_link').where('artist_id', '=', artistId).execute()
    if (links.length) {
      await trx
        .insertInto('artist_link')
        .values(links.map((l, position) => ({ artist_id: artistId, platform: l.platform, url: l.url, position })))
        .execute()
    }
  })
}

// GET /api/artists
router.get('/', async (_req, res, next) => {
  try {
    const artists = await db
      .selectFrom('artist as a')
      .innerJoin('users as u', 'u.user_id', 'a.user_id')
      .select([
        'a.artist_id',
        'a.user_id',
        'a.name',
        'a.bio',
        'a.genre',
        'a.act_type',
        'u.avatar_upload_id',
      ])
      .orderBy('a.name')
      .execute()
    res.json(artists.map(({ avatar_upload_id, ...a }) => ({ ...a, avatar_url: uploadUrl(avatar_upload_id) })))
  } catch (err) {
    next(err)
  }
})

// GET /api/artists/:id  Profile with links, audio clips, every show (upcoming
// and past) and the venues they have played.
router.get('/:id', optionalAuth, async (req, res, next) => {
  const id = parseId(String(req.params.id))
  if (!id) {
    res.status(400).json({ error: 'Invalid artist id' })
    return
  }

  try {
    const artist = await db
      .selectFrom('artist as a')
      .innerJoin('users as u', 'u.user_id', 'a.user_id')
      .select([
        'a.artist_id',
        'a.user_id',
        'a.name',
        'a.bio',
        'a.genre',
        'a.act_type',
        'u.username',
        'u.location',
        'u.avatar_upload_id',
        'u.banner_upload_id',
      ])
      .where('a.artist_id', '=', id)
      .executeTakeFirst()

    if (!artist) {
      res.status(404).json({ error: 'Artist not found' })
      return
    }

    const links = await db
      .selectFrom('artist_link')
      .select(['link_id', 'platform', 'url'])
      .where('artist_id', '=', id)
      .orderBy('position')
      .execute()

    const tracks = await db
      .selectFrom('artist_track')
      .select(['track_id', 'title', 'upload_id', 'created_at'])
      .where('artist_id', '=', id)
      .orderBy('track_id')
      .execute()

    const concerts = await db
      .selectFrom('concert_artist')
      .innerJoin('concert', 'concert.concert_id', 'concert_artist.concert_id')
      .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
      .select([
        'concert.concert_id',
        'concert.title',
        'concert.date',
        'concert.ticket_price',
        'venue.venue_id',
        'venue.name as venue_name',
        'venue.city as venue_city',
      ])
      .where('concert_artist.artist_id', '=', id)
      .orderBy('concert.date')
      .execute()

    // Venues from shows that have already started, most recent first
    const now = Date.now()
    const played = new Map<number, { venue_id: number; name: string; city: string; shows: number; last_played: Date }>()
    for (const c of concerts) {
      if (c.date.getTime() > now) continue
      const v = played.get(c.venue_id)
      if (v) {
        v.shows += 1
        if (c.date > v.last_played) v.last_played = c.date
      } else {
        played.set(c.venue_id, { venue_id: c.venue_id, name: c.venue_name, city: c.venue_city, shows: 1, last_played: c.date })
      }
    }
    const venues_played = [...played.values()].sort((a, b) => b.last_played.getTime() - a.last_played.getTime())

    const { avatar_upload_id, banner_upload_id, ...rest } = artist
    res.json({
      ...rest,
      avatar_url: uploadUrl(avatar_upload_id),
      banner_url: uploadUrl(banner_upload_id),
      links,
      tracks: tracks.map(({ upload_id, ...t }) => ({ ...t, url: uploadUrl(upload_id) })),
      concerts,
      venues_played,
      ...(await followSummary('artist', id, req.user_id)),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch artist' })
  }
})

// POST /api/artists { name, bio?, genre?, act_type?, links? }
router.post('/', requireAuth, requireRole('artist'), async (req, res) => {
  const parsed = parseArtistBody(req.body ?? {}, true)
  if (typeof parsed === 'string') {
    res.status(400).json({ error: parsed })
    return
  }
  const { links, ...fields } = parsed

  try {
    const artist = await db
      .insertInto('artist')
      .values({
        user_id: req.user_id!,
        name: fields.name!,
        bio: fields.bio ?? null,
        genre: fields.genre ?? null,
        act_type: fields.act_type ?? null,
      })
      .returning([...ARTIST_COLUMNS])
      .executeTakeFirstOrThrow()
    if (links) await replaceLinks(artist.artist_id, links)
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

// PUT /api/artists/:id  Same fields as POST, all optional. links replaces the whole list.
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const artist = await ownedArtist(req, res)
    if (!artist) return

    const parsed = parseArtistBody(req.body ?? {}, false)
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed })
      return
    }
    const { links, ...updates } = parsed
    if (Object.keys(updates).length === 0 && links === undefined) {
      res.status(400).json({ error: 'Nothing to update' })
      return
    }

    if (Object.keys(updates).length > 0) {
      await db.updateTable('artist').set(updates).where('artist_id', '=', artist.artist_id).execute()
    }
    if (links) await replaceLinks(artist.artist_id, links)

    const updated = await db
      .selectFrom('artist')
      .select([...ARTIST_COLUMNS])
      .where('artist_id', '=', artist.artist_id)
      .executeTakeFirstOrThrow()
    res.json(updated)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update artist' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const artist = await ownedArtist(req, res)
    if (!artist) return

    // Audio clips are stored as uploads; remove them along with the profile
    const tracks = await db
      .selectFrom('artist_track')
      .select('upload_id')
      .where('artist_id', '=', artist.artist_id)
      .execute()
    await db.deleteFrom('artist').where('artist_id', '=', artist.artist_id).execute()
    if (tracks.length) {
      await db.deleteFrom('upload').where('upload_id', 'in', tracks.map((t) => t.upload_id)).execute()
    }
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete artist' })
  }
})

//Audio clips

// POST /api/artists/:id/tracks { title, upload_id }  (upload the audio to /api/uploads first)
router.post('/:id/tracks', requireAuth, async (req, res, next) => {
  try {
    const artist = await ownedArtist(req, res)
    if (!artist) return

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
    if (!title || title.length > 100) {
      res.status(400).json({ error: 'title is required and must be 100 characters or fewer' })
      return
    }
    const uploadId = Number(req.body?.upload_id)
    if (!Number.isInteger(uploadId) || !(await ownsUpload(uploadId, req.user_id!, 'audio'))) {
      res.status(400).json({ error: 'upload_id must be an audio file you uploaded' })
      return
    }

    const count = await db
      .selectFrom('artist_track')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('artist_id', '=', artist.artist_id)
      .executeTakeFirstOrThrow()
    if (Number(count.n) >= MAX_TRACKS) {
      res.status(409).json({ error: `You can have at most ${MAX_TRACKS} clips. Delete one first.` })
      return
    }

    const track = await db
      .insertInto('artist_track')
      .values({ artist_id: artist.artist_id, upload_id: uploadId, title })
      .returning(['track_id', 'title', 'upload_id', 'created_at'])
      .executeTakeFirstOrThrow()
    const { upload_id, ...rest } = track
    res.status(201).json({ ...rest, url: uploadUrl(upload_id) })
  } catch (err) {
    next(err)
  }
})

// DELETE /api/artists/:id/tracks/:trackId
router.delete('/:id/tracks/:trackId', requireAuth, async (req, res, next) => {
  try {
    const artist = await ownedArtist(req, res)
    if (!artist) return
    const trackId = parseId(String(req.params.trackId))
    const track = trackId
      ? await db
          .selectFrom('artist_track')
          .select(['track_id', 'upload_id'])
          .where('track_id', '=', trackId)
          .where('artist_id', '=', artist.artist_id)
          .executeTakeFirst()
      : undefined
    if (!track) {
      res.status(404).json({ error: 'Clip not found' })
      return
    }
    // Deleting the upload also deletes the track row (foreign key cascade)
    await db.deleteFrom('upload').where('upload_id', '=', track.upload_id).execute()
    res.json({ success: true })
  } catch (err) {
    next(err)
  }
})

// PUT /api/artists/:id/follow and DELETE /api/artists/:id/follow
router.put('/:id/follow', requireAuth, followHandler('artist', true))
router.delete('/:id/follow', requireAuth, followHandler('artist', false))

export default router
