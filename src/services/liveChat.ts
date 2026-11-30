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
