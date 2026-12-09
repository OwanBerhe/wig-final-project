import { db } from '../db'

export type LiveMessage = {
  message_id: number
  concert_id: number
  user_id: number
  username: string
  body: string
  sent_at: Date
}

function liveMessageQuery() {
  return db
    .selectFrom('live_chat_message as m')
    .innerJoin('users as u', 'u.user_id', 'm.user_id')
    .select(['m.message_id', 'm.concert_id', 'm.user_id', 'u.username', 'm.body', 'm.sent_at'])
}

export async function concertExists(concertId: number) {
  const row = await db
    .selectFrom('concert')
    .select('concert_id')
    .where('concert_id', '=', concertId)
    .executeTakeFirst()
  return !!row
}

// Live chat is for people who are at the show. Concerts have no end time, so
// "at the show" means: from an hour before the start until 6 hours after it.
export const LIVE_CHAT_OPENS_BEFORE_MS = 60 * 60_000
export const LIVE_CHAT_CLOSES_AFTER_MS = 6 * 60 * 60_000

export function isLiveWindow(date: Date, now = Date.now()) {
  const start = date.getTime()
  return now >= start - LIVE_CHAT_OPENS_BEFORE_MS && now <= start + LIVE_CHAT_CLOSES_AFTER_MS
}

// Who may read a concert's live chat: ticket holders, the venue owner and
// the artists on the lineup (the people who are actually in the room).
export async function hasLiveChatPass(concertId: number, userId: number) {
  const row = await db
    .selectFrom('concert as c')
    .innerJoin('venue as v', 'v.venue_id', 'c.venue_id')
    .select((eb) => [
      'v.owner_id',
      eb
        .exists(
          eb
            .selectFrom('ticket as t')
            .select('t.ticket_id')
            .whereRef('t.concert_id', '=', 'c.concert_id')
            .where('t.user_id', '=', userId)
        )
        .as('has_ticket'),
      eb
        .exists(
          eb
            .selectFrom('concert_artist as ca')
            .innerJoin('artist as a', 'a.artist_id', 'ca.artist_id')
            .select('a.artist_id')
            .whereRef('ca.concert_id', '=', 'c.concert_id')
            .where('a.user_id', '=', userId)
        )
        .as('is_performer'),
    ])
    .where('c.concert_id', '=', concertId)
    .executeTakeFirst()
  if (!row) return false
  return row.owner_id === userId || !!row.has_ticket || !!row.is_performer
}

export type LiveChatAccess = 'ok' | 'not_found' | 'no_pass' | 'closed'

// Reading needs a pass. Sending also needs the chat to be open (show time).
export async function liveChatAccess(
  concertId: number,
  userId: number,
  action: 'read' | 'send'
): Promise<LiveChatAccess> {
  const concert = await db
    .selectFrom('concert')
    .select('date')
    .where('concert_id', '=', concertId)
    .executeTakeFirst()
  if (!concert) return 'not_found'
  if (!(await hasLiveChatPass(concertId, userId))) return 'no_pass'
  if (action === 'send' && !isLiveWindow(concert.date)) return 'closed'
  return 'ok'
}

export const LIVE_CHAT_ERRORS: Record<Exclude<LiveChatAccess, 'ok'>, { status: number; error: string }> = {
  not_found: { status: 404, error: 'Concert not found' },
  no_pass: { status: 403, error: 'Live chat is only for people with a ticket to this show' },
  closed: { status: 403, error: 'Live chat opens an hour before the show and closes after it' },
}

// Newest `limit` messages for a concert, returned oldest first
export async function listLiveMessages(concertId: number, limit = 100): Promise<LiveMessage[]> {
  const rows = await liveMessageQuery()
    .where('m.concert_id', '=', concertId)
    .orderBy('m.message_id', 'desc')
    .limit(limit)
    .execute()
  return rows.reverse()
}

export async function createLiveMessage(
  concertId: number,
  userId: number,
  body: string
): Promise<LiveMessage> {
  const { message_id } = await db
    .insertInto('live_chat_message')
    .values({ concert_id: concertId, user_id: userId, body })
    .returning('message_id')
    .executeTakeFirstOrThrow()

  return liveMessageQuery().where('m.message_id', '=', message_id).executeTakeFirstOrThrow()
}
