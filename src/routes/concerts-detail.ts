import { Router } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'
import { cleanBody } from '../services/chat'
import { LIVE_CHAT_ERRORS, listLiveMessages, liveChatAccess } from '../services/liveChat'
import { postLiveMessage } from '../realtime'
import { uploadUrl } from '../services/uploads'

// Kept separate from the main concerts router so we don't edit the same file.
// Mount alongside it: api.use('/concerts', concertsDetailRouter)
const router = Router()

router.get('/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid concert id' })
    return
  }

  try {
    const concert = await db
      .selectFrom('concert')
      .innerJoin('venue', 'venue.venue_id', 'concert.venue_id')
      .select([
        'concert.concert_id',
        'concert.title',
        'concert.date',
        'concert.ticket_price',
        'venue.venue_id',
        'venue.owner_id',
        'venue.name as venue_name',
        'venue.city as venue_city',
      ])
      .where('concert.concert_id', '=', id)
      .executeTakeFirst()

    if (!concert) {
      res.status(404).json({ error: 'Concert not found' })
      return
    }

    const artists = await db
      .selectFrom('concert_artist')
      .innerJoin('artist', 'artist.artist_id', 'concert_artist.artist_id')
      .innerJoin('users', 'users.user_id', 'artist.user_id')
      .select(['artist.artist_id', 'artist.name', 'users.avatar_upload_id'])
      .where('concert_artist.concert_id', '=', id)
      .execute()

    res.json({
      ...concert,
      artists: artists.map(({ avatar_upload_id, ...a }) => ({ ...a, avatar_url: uploadUrl(avatar_upload_id) })),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch concert' })
  }
})

// Live chat for a concert, oldest first (latest 100). Only for people with a
// pass (ticket holders, the venue owner and the lineup), per the PRD.
router.get('/:id/messages', requireAuth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid concert id' })
    return
  }

  try {
    const access = await liveChatAccess(id, req.user_id!, 'read')
    if (access !== 'ok') {
      const { status, error } = LIVE_CHAT_ERRORS[access]
      res.status(status).json({ error })
      return
    }
    res.json(await listLiveMessages(id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch messages' })
  }
})

// POST /api/concerts/:id/messages { body }
// Same as sending 'send_live' over the WebSocket: saved, then broadcast to the room.
router.post('/:id/messages', requireAuth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid concert id' })
    return
  }

  try {
    const cleaned = cleanBody(req.body?.body)
    if ('error' in cleaned) {
      res.status(400).json({ error: cleaned.error })
      return
    }
    const access = await liveChatAccess(id, req.user_id!, 'send')
    if (access !== 'ok') {
      const { status, error } = LIVE_CHAT_ERRORS[access]
      res.status(status).json({ error })
      return
    }
    res.status(201).json(await postLiveMessage(id, req.user_id!, cleaned.body))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to send message' })
  }
})

export default router
