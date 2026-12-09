import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { db } from '../db'
import { optionalAuth, requireAuth } from '../middleware/auth'
import { deleteIfUnused, ownsUpload, uploadUrl } from '../services/uploads'

const router = Router()

const MAX_LOCATION = 100
const MAX_BIO = 1000
const MAX_USERNAME = 50
// Handles can be changed once every 15 days
const USERNAME_COOLDOWN_DAYS = 15
const USERNAME_COOLDOWN_MS = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60_000

// When this account may next change its handle (null = it can now)
function nextUsernameChange(changedAt: Date | null): Date | null {
    if (!changedAt) return null
    const next = new Date(changedAt.getTime() + USERNAME_COOLDOWN_MS)
    return next.getTime() > Date.now() ? next : null
}

// Signed-in users only: the chat page uses this to pick who to message.
// Only public fields are returned (no email or location).
// Accounts are created through POST /api/auth/register, which validates input.
router.get('/', requireAuth, async (_req, res, next) => {
    try {
        const users = await db
            .selectFrom('users')
            .select(['user_id', 'username', 'role', 'avatar_upload_id'])
            .orderBy('username')
            .execute()
        res.json(
            users.map(({ avatar_upload_id, ...u }) => ({ ...u, avatar_url: uploadUrl(avatar_upload_id) }))
        )
    } catch (err) {
        next(err)
    }
})

// ---------- Your own account ----------

async function myProfile(userId: number) {
    const u = await db
        .selectFrom('users')
        .select([
            'user_id',
            'email',
            'username',
            'role',
            'location',
            'bio',
            'show_history',
            'avatar_upload_id',
            'banner_upload_id',
            'username_changed_at',
        ])
        .where('user_id', '=', userId)
        .executeTakeFirst()
    if (!u) return null
    const { avatar_upload_id, banner_upload_id, username_changed_at, ...rest } = u
    return {
        ...rest,
        avatar_url: uploadUrl(avatar_upload_id),
        banner_url: uploadUrl(banner_upload_id),
        username_changed_at,
        // When the handle can next be changed; null means it can be changed now
        username_change_available_at: nextUsernameChange(username_changed_at),
    }
}

// GET /api/users/me
router.get('/me', requireAuth, async (req, res, next) => {
    try {
        const me = await myProfile(req.user_id!)
        if (!me) {
            res.status(404).json({ error: 'Account not found' })
            return
        }
        res.json(me)
    } catch (err) {
        next(err)
    }
})

// PUT /api/users/me { username?, location?, bio?, show_history?, avatar_upload_id?, banner_upload_id? }
// username (your handle) can be changed once every 15 days.
// Send null to clear a field. Image ids must be images you uploaded.
router.put('/me', requireAuth, async (req, res, next) => {
    try {
        const me = req.user_id!
        const body = req.body ?? {}
        const updates: {
            username?: string
            username_changed_at?: Date
            location?: string | null
            bio?: string | null
            show_history?: boolean
            avatar_upload_id?: number | null
            banner_upload_id?: number | null
        } = {}

        for (const [field, max] of [
            ['location', MAX_LOCATION],
            ['bio', MAX_BIO],
        ] as const) {
            if (body[field] === undefined) continue
            if (body[field] !== null && typeof body[field] !== 'string') {
                res.status(400).json({ error: `${field} must be text` })
                return
            }
            const value = (body[field] ?? '').trim()
            if (value.length > max) {
                res.status(400).json({ error: `${field} must be ${max} characters or fewer` })
                return
            }
            updates[field] = value || null
        }

        // Handle: only counts as a change when it's actually different
        if (body.username !== undefined) {
            const username = typeof body.username === 'string' ? body.username.trim() : ''
            if (!username || username.length > MAX_USERNAME) {
                res.status(400).json({ error: `Handle must be 1 to ${MAX_USERNAME} characters` })
                return
            }
            const current = await db
                .selectFrom('users')
                .select(['username', 'username_changed_at'])
                .where('user_id', '=', me)
                .executeTakeFirstOrThrow()
            if (username !== current.username) {
                const next = nextUsernameChange(current.username_changed_at)
                if (next) {
                    res.status(429).json({
                        error: `You can change your handle again on ${next.toDateString()}`,
                        username_change_available_at: next,
                    })
                    return
                }
                updates.username = username
                updates.username_changed_at = new Date()
            }
        }

        if (body.show_history !== undefined) {
            if (typeof body.show_history !== 'boolean') {
                res.status(400).json({ error: 'show_history must be true or false' })
                return
            }
            updates.show_history = body.show_history
        }

        for (const field of ['avatar_upload_id', 'banner_upload_id'] as const) {
            if (body[field] === undefined) continue
            if (body[field] === null) {
                updates[field] = null
                continue
            }
            const id = Number(body[field])
            if (!Number.isInteger(id) || !(await ownsUpload(id, me, 'image'))) {
                res.status(400).json({ error: `${field} must be an image you uploaded` })
                return
            }
            updates[field] = id
        }

        if (Object.keys(updates).length === 0) {
            res.status(400).json({ error: 'Nothing to update' })
            return
        }

        const before = await db
            .selectFrom('users')
            .select(['avatar_upload_id', 'banner_upload_id'])
            .where('user_id', '=', me)
            .executeTakeFirstOrThrow()

        try {
            const result = await db
                .updateTable('users')
                .set(updates)
                .where('user_id', '=', me)
                // Re-checked here so two quick saves can't both change the handle
                .$if(updates.username !== undefined, (qb) =>
                    qb.where((eb) =>
                        eb.or([
                            eb('username_changed_at', 'is', null),
                            eb('username_changed_at', '<=', new Date(Date.now() - USERNAME_COOLDOWN_MS)),
                        ])
                    )
                )
                .executeTakeFirst()
            if (Number(result.numUpdatedRows) === 0) {
                res.status(429).json({ error: `You can only change your handle once every ${USERNAME_COOLDOWN_DAYS} days` })
                return
            }
        } catch (err) {
            if ((err as { code?: string }).code === '23505') {
                res.status(409).json({ error: 'That handle is already taken' })
                return
            }
            throw err
        }

        // Old pictures that were replaced or removed are no longer needed
        if (updates.avatar_upload_id !== undefined && before.avatar_upload_id !== updates.avatar_upload_id) {
            await deleteIfUnused(before.avatar_upload_id)
        }
        if (updates.banner_upload_id !== undefined && before.banner_upload_id !== updates.banner_upload_id) {
            await deleteIfUnused(before.banner_upload_id)
        }

        res.json(await myProfile(me))
    } catch (err) {
        next(err)
    }
})

// DELETE /api/users/me { password }
// Permanently deletes the account and everything that belongs to it: posts,
// comments, ratings, tickets, messages, uploads, the artist profile, and any
// venues you own along with their concerts.
router.delete('/me', requireAuth, async (req, res, next) => {
    try {
        const password = typeof req.body?.password === 'string' ? req.body.password : ''
        if (!password) {
            res.status(400).json({ error: 'Enter your password to delete your account' })
            return
        }
        const user = await db
            .selectFrom('users')
            .select(['user_id', 'password_hash'])
            .where('user_id', '=', req.user_id!)
            .executeTakeFirst()
        if (!user) {
            res.status(404).json({ error: 'Account not found' })
            return
        }
        if (!(await bcrypt.compare(password, user.password_hash))) {
            res.status(403).json({ error: 'Password is incorrect' })
            return
        }

        await db.deleteFrom('users').where('user_id', '=', user.user_id).execute()
        res.json({ success: true })
    } catch (err) {
        next(err)
    }
})

// GET /api/users/me/following  The venues and artists you follow
router.get('/me/following', requireAuth, async (req, res, next) => {
    try {
        const me = req.user_id!
        const venues = await db
            .selectFrom('venue_follow as f')
            .innerJoin('venue as v', 'v.venue_id', 'f.venue_id')
            .select(['v.venue_id', 'v.name', 'v.city'])
            .where('f.user_id', '=', me)
            .orderBy('v.name')
            .execute()
        const artists = await db
            .selectFrom('artist_follow as f')
            .innerJoin('artist as a', 'a.artist_id', 'f.artist_id')
            .select(['a.artist_id', 'a.name', 'a.genre'])
            .where('f.user_id', '=', me)
            .orderBy('a.name')
            .execute()
        res.json({ venues, artists })
    } catch (err) {
        next(err)
    }
})

// ---------- Public profiles ----------

// GET /api/users/:id  Public profile. The W.I.G. history (shows the person had a
// ticket for that have started, with their rating) is included when they chose
// to show it, or when you are looking at your own profile.
router.get('/:id', optionalAuth, async (req, res, next) => {
    try {
        const id = Number(req.params.id)
        if (!Number.isInteger(id) || id < 1) {
            res.status(400).json({ error: 'Invalid user id' })
            return
        }
        const u = await db
            .selectFrom('users')
            .select([
                'user_id',
                'username',
                'role',
                'location',
                'bio',
                'show_history',
                'avatar_upload_id',
                'banner_upload_id',
            ])
            .where('user_id', '=', id)
            .executeTakeFirst()
        if (!u) {
            res.status(404).json({ error: 'User not found' })
            return
        }

        const artist = await db
            .selectFrom('artist')
            .select(['artist_id', 'name'])
            .where('user_id', '=', id)
            .executeTakeFirst()

        const venues = await db
            .selectFrom('venue')
            .select(['venue_id', 'name', 'city'])
            .where('owner_id', '=', id)
            .orderBy('name')
            .execute()

        const isMe = req.user_id === id
        let history = null
        if (u.show_history || isMe) {
            const rows = await db
                .selectFrom('ticket as t')
                .innerJoin('concert as c', 'c.concert_id', 't.concert_id')
                .innerJoin('venue as v', 'v.venue_id', 'c.venue_id')
                .leftJoin('rating as r', (join) =>
                    join.onRef('r.concert_id', '=', 't.concert_id').onRef('r.user_id', '=', 't.user_id')
                )
                .select([
                    'c.concert_id',
                    'c.title',
                    'c.date',
                    'v.venue_id',
                    'v.name as venue_name',
                    'v.city as venue_city',
                    'r.stars',
                ])
                .where('t.user_id', '=', id)
                .orderBy('c.date', 'desc')
                .execute()
            // Only shows that have started count as "went to"
            const now = Date.now()
            history = rows.filter((r) => r.date.getTime() <= now)
        }

        const { avatar_upload_id, banner_upload_id, ...rest } = u
        res.json({
            ...rest,
            avatar_url: uploadUrl(avatar_upload_id),
            banner_url: uploadUrl(banner_upload_id),
            is_me: isMe,
            artist: artist ?? null,
            venues,
            history,
        })
    } catch (err) {
        next(err)
    }
})

export default router
