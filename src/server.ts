import path from 'path'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import artistsRouter from './routes/artists'
import venuesRouter from './routes/venues'
import usersRouter from './routes/users'
import searchRouter from './routes/search'
import geocodeRouter from './routes/geocode'
import concertsRouter from './routes/concerts'
import concertsDetailRouter from './routes/concerts-detail'

import authRouter from './routes/auth'
import conversationsRouter from './routes/conversations'
import uploadsRouter from './routes/uploads'
import bookingsRouter from './routes/bookings'
import { concertSocialRouter, postsRouter } from './routes/social'
import { attachRealtime } from './realtime'
import { scheduleUploadSweep } from './services/uploads'

const app = express()
const PORT = Number(process.env.PORT) || 3000

// Render (and most hosts) put a proxy in front of the app. Trusting one hop
// makes req.ip the visitor's address, so rate limits apply per person
// instead of to everyone at once.
app.set('trust proxy', 1)
app.use(cors())
app.use(express.json())

// Everything the frontend calls lives under /api
const api = express.Router()
api.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})
api.use('/auth', authRouter)
api.use('/concerts', concertsDetailRouter)
api.use('/concerts', concertsRouter)
api.use('/concerts', concertSocialRouter)
api.use('/posts', postsRouter)
api.use('/artists', artistsRouter)
api.use('/venues', venuesRouter)
api.use('/users', usersRouter)
api.use('/search', searchRouter)
api.use('/geocode', geocodeRouter)
api.use('/conversations', conversationsRouter)
api.use('/uploads', uploadsRouter)
api.use('/bookings', bookingsRouter)
app.use('/api', api)

// In production the built React app is served by this same server, so the
// frontend and API share one URL (no CORS or proxy needed)
const frontendDist = path.join(__dirname, '../frontend/dist')
app.use(express.static(frontendDist))
app.get(/^\/(?!api|ws).*/, (_req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'))
})

// Catch-all error handler: always returns JSON
// Body-parser errors (bad JSON, file too large) carry a 4xx status: pass it on.
app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.status && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({
      error: err.status === 413 ? 'That file is too large' : err.message || 'Bad request',
    })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Server error' })
})

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})

// Live chat: WebSocket server at ws://localhost:PORT/ws
attachRealtime(server)

// Clean up uploads nothing uses any more (keeps the 1 GB database in check)
scheduleUploadSweep()