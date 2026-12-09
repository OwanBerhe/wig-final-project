import { Router } from 'express'
import { db } from '../db'
import { requireAuth } from '../middleware/auth'

const router = Router()

// Signed-in users only: the chat page uses this to pick who to message.
// Only public fields are returned (no email or location).
// Accounts are created through POST /api/auth/register, which validates input.
router.get('/', requireAuth, async (_req, res) => {
  try {
    const users = await db
      .selectFrom('users')
      .select(['user_id', 'username', 'role'])
      .orderBy('username')
      .execute()
    res.json(users)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch users' })
  }
})

export default router
