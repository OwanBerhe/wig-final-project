import 'dotenv/config'
import type { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { db } from '../db'
import type { UserRole } from '../types/db'

const secret = process.env.JWT_SECRET

if (!secret) {
  throw new Error('JWT_SECRET is not set. Add it to your .env file.')
}

declare global {
  namespace Express {
    interface Request {
      user_id?: number
    }
  }
}

export function signToken(user_id: number): string {
  return jwt.sign({ user_id }, secret as string, { expiresIn: '7d' })
}

// Returns the user id inside a valid token, or null. Shared by the HTTP
// middleware below and the WebSocket server (which can't send headers).
export function verifyToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, secret as string) as { user_id?: unknown }
    return typeof payload.user_id === 'number' ? payload.user_id : null
  } catch {
    return null
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing token' })
    return
  }

  const user_id = verifyToken(header.slice(7))
  if (!user_id) {
    res.status(401).json({ error: 'Invalid or expired token' })
    return
  }

  req.user_id = user_id
  next()
}

// Use after requireAuth. Lets the request through only for users with one of
// these roles (the role is read from the database, so a changed role applies at once).
export function requireRole(...roles: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await db
        .selectFrom('users')
        .select('role')
        .where('user_id', '=', req.user_id!)
        .executeTakeFirst()
      if (!user) {
        res.status(401).json({ error: 'Account not found' })
        return
      }
      if (!roles.includes(user.role)) {
        const names = roles.map((r) => r.replace('_', ' ')).join(' or ')
        res.status(403).json({ error: `Only ${names} accounts can do this` })
        return
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}

// For public routes that show extra info to signed-in users (your rating,
// your ticket). Sets req.user_id when a valid token is sent, never rejects.
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    const user_id = verifyToken(header.slice(7))
    if (user_id) req.user_id = user_id
  }
  next()
}