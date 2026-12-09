import type { Server } from 'http'
import { WebSocketServer, WebSocket } from 'ws'
import { verifyToken } from './middleware/auth'
import { cleanBody, createMessage, getMemberIds, isMember } from './services/chat'
import type { ChatMessage, ConversationSummary } from './services/chat'
import { LIVE_CHAT_ERRORS, createLiveMessage, liveChatAccess } from './services/liveChat'
import type { LiveMessage } from './services/liveChat'

// Server -> client events
export type ServerEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'conversation'; conversation_id: number }
  | { type: 'live_message'; message: LiveMessage }
  | { type: 'error'; error: string; client_id?: string }

// Client -> server events
type ClientEvent =
  // private / group message
  | { type: 'send'; conversation_id: number; body: string; client_id?: string }
  // concert live chat: join a concert's room to receive its messages, then send
  | { type: 'join_concert'; concert_id: number }
  | { type: 'leave_concert'; concert_id: number }
  | { type: 'send_live'; concert_id: number; body: string; client_id?: string }

// Every open socket, grouped by user (one user can have several tabs open)
const socketsByUser = new Map<number, Set<WebSocket>>()
// Sockets watching each concert's live chat
const socketsByConcert = new Map<number, Set<WebSocket>>()

export function sendToUsers(userIds: number[], event: ServerEvent) {
  const data = JSON.stringify(event)
  for (const id of userIds) {
    for (const socket of socketsByUser.get(id) ?? []) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data)
    }
  }
}

function sendToConcert(concertId: number, event: ServerEvent) {
  const data = JSON.stringify(event)
  for (const socket of socketsByConcert.get(concertId) ?? []) {
    if (socket.readyState === WebSocket.OPEN) socket.send(data)
  }
}

// Saves a message to Postgres, then pushes it to every member of the
// conversation. Used by both the REST endpoint and the WebSocket handler.
export async function postMessage(
  conversationId: number,
  senderId: number,
  body: string
): Promise<ChatMessage> {
  const message = await createMessage(conversationId, senderId, body)
  sendToUsers(await getMemberIds(conversationId), { type: 'message', message })
  return message
}

// Same idea for concert live chat: save, then push to everyone in the room
export async function postLiveMessage(
  concertId: number,
  userId: number,
  body: string
): Promise<LiveMessage> {
  const message = await createLiveMessage(concertId, userId, body)
  sendToConcert(concertId, { type: 'live_message', message })
  return message
}

export function announceConversation(conversation: ConversationSummary) {
  sendToUsers(
    conversation.members.map((m) => m.user_id),
    { type: 'conversation', conversation_id: conversation.conversation_id }
  )
}

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' })
  wss.on('error', (err) => console.error('websocket server error:', err.message))
  const alive = new WeakMap<WebSocket, boolean>()

  wss.on('connection', (socket, req) => {
    // Browsers can't set headers on a WebSocket, so the JWT comes in the URL
    // and is checked before the connection is accepted
    const token = new URL(req.url ?? '', 'http://localhost').searchParams.get('token')
    const userId = token ? verifyToken(token) : null
    if (!userId) {
      socket.close(4401, 'Unauthorized')
      return
    }

    let sockets = socketsByUser.get(userId)
    if (!sockets) socketsByUser.set(userId, (sockets = new Set()))
    sockets.add(socket)
    const joinedConcerts = new Set<number>()
    alive.set(socket, true)

    socket.on('pong', () => alive.set(socket, true))
    // Without a listener, a malformed frame emits an unhandled 'error' and crashes the process.
    socket.on('error', (err) => console.error('socket error:', err.message))

    function leaveConcert(concertId: number) {
      joinedConcerts.delete(concertId)
      const room = socketsByConcert.get(concertId)
      room?.delete(socket)
      if (room?.size === 0) socketsByConcert.delete(concertId)
    }


    socket.on('message', async (raw) => {
      let event: ClientEvent
      try {
        event = JSON.parse(raw.toString())
      } catch {
        return reply(socket, { type: 'error', error: 'Invalid JSON' })
      }
      // JSON.parse can return null, numbers or strings, which are not events
      if (typeof event !== 'object' || event === null) {
        return reply(socket, { type: 'error', error: 'Invalid message' })
      }
      const clientId =
        'client_id' in event && typeof event.client_id === 'string' ? event.client_id : undefined

      try {
        switch (event?.type) {
          case 'send': {
            const conversationId = Number(event.conversation_id)
            const cleaned = cleanBody(event.body)
            if ('error' in cleaned) {
              return reply(socket, { type: 'error', error: cleaned.error, client_id: clientId })
            }
            if (!Number.isInteger(conversationId) || !(await isMember(conversationId, userId))) {
              return reply(socket, {
                type: 'error',
                error: 'Conversation not found',
                client_id: clientId,
              })
            }
            await postMessage(conversationId, userId, cleaned.body)
            return
          }

          case 'join_concert': {
            const concertId = Number(event.concert_id)
            if (!Number.isInteger(concertId)) {
              return reply(socket, { type: 'error', error: 'Concert not found' })
            }
            // Joining only receives messages, so a pass is enough (no time check)
            const access = await liveChatAccess(concertId, userId, 'read')
            if (access !== 'ok') {
              return reply(socket, { type: 'error', error: LIVE_CHAT_ERRORS[access].error })
            }
            joinedConcerts.add(concertId)
            let room = socketsByConcert.get(concertId)
            if (!room) socketsByConcert.set(concertId, (room = new Set()))
            room.add(socket)
            return
          }

          case 'leave_concert':
            leaveConcert(Number(event.concert_id))
            return

          case 'send_live': {
            const concertId = Number(event.concert_id)
            const cleaned = cleanBody(event.body)
            if ('error' in cleaned) {
              return reply(socket, { type: 'error', error: cleaned.error, client_id: clientId })
            }
            const access = Number.isInteger(concertId)
              ? await liveChatAccess(concertId, userId, 'send')
              : 'not_found'
            if (access !== 'ok') {
              return reply(socket, {
                type: 'error',
                error: LIVE_CHAT_ERRORS[access].error,
                client_id: clientId,
              })
            }
            await postLiveMessage(concertId, userId, cleaned.body)
            return
          }
        }
      } catch (err) {
        console.error(err)
        reply(socket, { type: 'error', error: 'Failed to send message', client_id: clientId })
      }
    })

    socket.on('close', () => {
      sockets.delete(socket)
      if (sockets.size === 0) socketsByUser.delete(userId)
      for (const concertId of [...joinedConcerts]) leaveConcert(concertId)
    })
  })

  // Drop connections that stopped answering pings (closed laptop, lost wifi)
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.get(socket)) {
        socket.terminate()
        continue
      }
      alive.set(socket, false)
      socket.ping()
    }
  }, 30_000)
  wss.on('close', () => clearInterval(heartbeat))

  return wss
}

function reply(socket: WebSocket, event: ServerEvent) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event))
}