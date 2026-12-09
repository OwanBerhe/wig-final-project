import express, { Router } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'
import { rateLimit } from '../middleware/rateLimit'
import { MAX_BYTES, MAX_UPLOAD_BYTES, checkStorage, sniff, uploadUrl } from '../services/uploads'

const router = Router()

// POST /api/uploads  (body: the raw file bytes, any Content-Type)
router.post(
  '/',
  requireAuth,
  rateLimit({ windowMs: 10 * 60_000, max: 30 }),
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (req, res, next) => {
    try {
      const data = req.body
      if (!Buffer.isBuffer(data) || data.length === 0) {
        res.status(400).json({ error: 'Send the file as the request body' })
        return
      }
      const type = sniff(data)
      if (!type) {
        res.status(415).json({ error: 'Use a PNG, JPEG, GIF or WebP image, or an MP3, M4A, WAV, OGG or FLAC audio file' })
        return
      }
      if (data.length > MAX_BYTES[type.kind]) {
        const mb = MAX_BYTES[type.kind] / 1024 / 1024
        res.status(413).json({ error: `${type.kind === 'image' ? 'Images' : 'Audio clips'} must be ${mb} MB or smaller` })
        return
      }
      const overLimit = await checkStorage(req.user_id!, data.length)
      if (overLimit) {
        res.status(507).json({ error: overLimit })
        return
      }

      const { upload_id } = await db
        .insertInto('upload')
        .values({ owner_id: req.user_id!, kind: type.kind, mime_type: type.mime, size_bytes: data.length, data })
        .returning('upload_id')
        .executeTakeFirstOrThrow()

      res.status(201).json({ upload_id, url: uploadUrl(upload_id), kind: type.kind, mime_type: type.mime })
    } catch (err) {
      next(err)
    }
  }
)

// GET /api/uploads/:id  serves the file. Supports Range requests so audio can seek.
router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: 'Invalid upload id' })
      return
    }
    const file = await db
      .selectFrom('upload')
      .select(['mime_type', 'data'])
      .where('upload_id', '=', id)
      .executeTakeFirst()
    if (!file) {
      res.status(404).json({ error: 'File not found' })
      return
    }

    const total = file.data.length
    res.set({
      'Content-Type': file.mime_type,
      'Accept-Ranges': 'bytes',
      // An upload never changes so browsers can cache it
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'inline',
    })

    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : total - Number(range[2])
      let end = range[1] && range[2] ? Number(range[2]) : total - 1
      start = Math.max(0, start)
      end = Math.min(end, total - 1)
      if (start > end) {
        res.status(416).set('Content-Range', `bytes */${total}`).end()
        return
      }
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${total}`)
      res.end(file.data.subarray(start, end + 1))
      return
    }
    res.end(file.data)
  } catch (err) {
    next(err)
  }
})

export default router
