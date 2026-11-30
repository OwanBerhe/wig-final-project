import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../AuthContext'
import { useChatSocket } from '../useChatSocket'
import type { LiveMessage, ServerEvent } from '../useChatSocket'

type Concert = {
  concert_id: number
  title: string
  date: string
  ticket_price: string
  venue_id: number
  owner_id: number
  venue_name: string
  venue_city: string
  artists: { artist_id: number; name: string }[]
}

type Social = {
  rating_average: number | null
  rating_count: number
  my_rating: number | null
  tickets_sold: number
  has_ticket: boolean
}

type Comment = {
  comment_id: number
  post_id: number
  user_id: number
  username: string
  parent_comment_id: number | null
  body: string
  created_at: string
}

type Post = {
  post_id: number
  author_id: number
  author_username: string
  body: string
  created_at: string
  comments: Comment[]
}

export default function Detail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // Tagged with the id it was loaded for, so changing the URL shows Loading again
  const [result, setResult] = useState<{ id?: string; concert?: Concert; error?: string }>({})

  useEffect(() => {
    api<Concert>(`/concerts/${id}`)
      .then((concert) => setResult({ id, concert }))
      .catch((e: Error) => setResult({ id, error: e.message }))
  }, [id])

  async function onDelete() {
    if (!window.confirm('Delete this concert?')) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api(`/concerts/${id}`, { method: 'DELETE' })
      navigate('/concerts')
    } catch (err) {
      setDeleteError((err as Error).message)
      setDeleting(false)
    }
  }

  if (result.id !== id) return <p>Loading...</p>
  if (result.error) return <p className="error">Error: {result.error}</p>
  const { concert } = result
  if (!concert) return <p>Concert not found.</p>

  const isOwner = user?.user_id === concert.owner_id

  return (
    <div>
      <h1>{concert.title}</h1>
      <div className="card">
        <p>
          <strong>When:</strong> {new Date(concert.date).toLocaleString()}
        </p>
        <p>
          <strong>Where:</strong>{' '}
          <Link to={`/venues/${concert.venue_id}`}>{concert.venue_name}</Link>, {concert.venue_city}
        </p>
        <p>
          <strong>Tickets:</strong> ${concert.ticket_price}
        </p>
        <p>
          <strong>Artists:</strong>{' '}
          {concert.artists.length ? concert.artists.map((a, i) => (
              <span key={a.artist_id}>
                {i > 0 && ', '}
                <Link to={`/artists/${a.artist_id}`}>{a.name}</Link>
              </span>
            )) : 'TBA'}
        </p>
      </div>
      {isOwner && (
        <p>
          <Link to={`/concerts/${concert.concert_id}/edit`}>Edit</Link>{' '}
          <button type="button" onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </p>
      )}
      {deleteError && <p className="error">{deleteError}</p>}

      {/* key resets each section's state when navigating to another concert */}
      <SocialBar key={`s${concert.concert_id}`} concertId={concert.concert_id} />
      <LiveChat key={`c${concert.concert_id}`} concertId={concert.concert_id} />
      <Posts key={`p${concert.concert_id}`} concertId={concert.concert_id} />
    </div>
  )
}

// ---------- Rating + ticket ----------

function SocialBar({ concertId }: { concertId: number }) {
  const { token } = useAuth()
  const [social, setSocial] = useState<Social | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<Social>(`/concerts/${concertId}/social`)
      .then(setSocial)
      .catch((e: Error) => setError(e.message))
  }, [concertId, token])

  async function act(method: string, path: string, body?: object) {
    setBusy(true)
    setError(null)
    try {
      setSocial(
        await api<Social>(`/concerts/${concertId}${path}`, {
          method,
          body: body ? JSON.stringify(body) : undefined,
        })
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!social) return error ? <p className="error">{error}</p> : null

  return (
    <div className="card social-bar">
      <div>
        <strong>Rating:</strong>{' '}
        {social.rating_average === null
          ? 'No ratings yet'
          : `${social.rating_average} / 5 (${social.rating_count} ${social.rating_count === 1 ? 'rating' : 'ratings'})`}
        {token && (
          <div className="stars" role="group" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={'star' + (social.my_rating !== null && n <= social.my_rating ? ' on' : '')}
                onClick={() => act('PUT', '/rating', { stars: n })}
                disabled={busy}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                aria-pressed={social.my_rating === n}
              >
                ★
              </button>
            ))}
            {social.my_rating !== null && (
              <button type="button" className="link-button" onClick={() => act('DELETE', '/rating')} disabled={busy}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <strong>Tickets:</strong> {social.tickets_sold} going
        {token &&
          (social.has_ticket ? (
            <p>
              You have a ticket.{' '}
              <button type="button" onClick={() => act('DELETE', '/ticket')} disabled={busy}>
                Cancel ticket
              </button>
            </p>
          ) : (
            <p>
              <button type="button" onClick={() => act('POST', '/ticket')} disabled={busy}>
                Get ticket
              </button>
            </p>
          ))}
      </div>

      {!token && (
        <p className="chat-muted">
          <Link to="/login">Log in</Link> to rate or get a ticket.
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

// ---------- Live chat ----------

function LiveChat({ concertId }: { concertId: number }) {
  const { token, user } = useAuth()
  const [messages, setMessages] = useState<LiveMessage[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const loadMessages = useCallback(() => {
    api<LiveMessage[]>(`/concerts/${concertId}/messages`)
      .then(setMessages)
      .catch((e: Error) => setError(e.message))
  }, [concertId])

  useEffect(loadMessages, [loadMessages])

  const onEvent = useCallback(
    (event: ServerEvent) => {
      if (event.type === 'error') return setError(event.error)
      if (event.type !== 'live_message' || event.message.concert_id !== concertId) return
      const msg = event.message
      setMessages((prev) =>
        !prev || prev.some((m) => m.message_id === msg.message_id) ? prev : [...prev, msg]
      )
    },
    [concertId]
  )

  // Join this concert's room on every (re)connect and catch up on anything missed.
  // sendEvent is read through a ref because it comes from the hook below.
  const sendEventRef = useRef<(e: Record<string, unknown>) => boolean>(() => false)
  const onOpen = useCallback(() => {
    sendEventRef.current({ type: 'join_concert', concert_id: concertId })
    loadMessages()
  }, [concertId, loadMessages])

  const { status, sendEvent } = useChatSocket(token, onEvent, onOpen)
  useLayoutEffect(() => {
    sendEventRef.current = sendEvent
  })

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  async function onSend(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body) return
    setDraft('')
    setError(null)
    // The server echoes the saved message to everyone in the room, including us
    if (sendEvent({ type: 'send_live', concert_id: concertId, body })) return
    try {
      const msg = await api<LiveMessage>(`/concerts/${concertId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      })
      onEvent({ type: 'live_message', message: msg })
    } catch (err) {
      setDraft(body)
      setError((err as Error).message)
    }
  }

  return (
    <section>
      <h2>
        Live chat{' '}
        {token && <small className={`chat-status ${status}`}>{status === 'open' ? 'Live' : status === 'connecting' ? 'Connecting...' : 'Offline'}</small>}
      </h2>
      <div className="card live-chat">
        <div className="live-chat-messages" ref={scrollRef}>
          {messages === null && <p className="chat-muted">Loading...</p>}
          {messages?.length === 0 && <p className="chat-muted">No messages yet.</p>}
          {messages?.map((m) => (
            <p key={m.message_id} className={m.user_id === user?.user_id ? 'mine' : undefined}>
              <strong>{m.username}</strong>{' '}
              <small>{new Date(m.sent_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>
              <br />
              {m.body}
            </p>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        {token ? (
          <form className="chat-compose" onSubmit={onSend}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Say something about the show"
              maxLength={2000}
            />
            <button type="submit" disabled={!draft.trim()}>
              Send
            </button>
          </form>
        ) : (
          <p className="chat-muted">
            <Link to="/login">Log in</Link> to join the chat.
          </p>
        )}
      </div>
    </section>
  )
}

// ---------- Posts + comments ----------

function Posts({ concertId }: { concertId: number }) {
  const { token } = useAuth()
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<Post[]>(`/concerts/${concertId}/posts`)
      .then(setPosts)
      .catch((e: Error) => setError(e.message))
  }, [concertId])

  async function onPost(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body) return
    setBusy(true)
    setError(null)
    try {
      const post = await api<Post>(`/concerts/${concertId}/posts`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      })
      setPosts((prev) => [post, ...(prev ?? [])])
      setDraft('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function addComment(postId: number, comment: Comment) {
    setPosts((prev) =>
      prev?.map((p) => (p.post_id === postId ? { ...p, comments: [...p.comments, comment] } : p)) ?? prev
    )
  }

  return (
    <section>
      <h2>Posts</h2>
      {token ? (
        <form className="post-form" onSubmit={onPost}>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Was it good? Write a post"
            rows={3}
            maxLength={2000}
          />
          <button type="submit" disabled={busy || !draft.trim()}>
            Post
          </button>
        </form>
      ) : (
        <p className="chat-muted">
          <Link to="/login">Log in</Link> to write a post or comment.
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {posts === null && !error && <p>Loading...</p>}
      {posts?.length === 0 && <p className="chat-muted">No posts yet.</p>}
      {posts?.map((p) => (
        <PostCard key={p.post_id} post={p} canComment={!!token} onComment={(c) => addComment(p.post_id, c)} />
      ))}
    </section>
  )
}

function PostCard({
  post,
  canComment,
  onComment,
}: {
  post: Post
  canComment: boolean
  onComment: (c: Comment) => void
}) {
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const byId = new Map(post.comments.map((c) => [c.comment_id, c]))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body) return
    setBusy(true)
    setError(null)
    try {
      onComment(
        await api<Comment>(`/posts/${post.post_id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body, parent_comment_id: replyTo?.comment_id }),
        })
      )
      setDraft('')
      setReplyTo(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="card post">
      <p className="post-meta">
        <strong>{post.author_username}</strong> <small>{new Date(post.created_at).toLocaleString()}</small>
      </p>
      <p className="post-body">{post.body}</p>

      {post.comments.length > 0 && (
        <ul className="comments">
          {post.comments.map((c) => {
            const parent = c.parent_comment_id ? byId.get(c.parent_comment_id) : undefined
            return (
              <li key={c.comment_id}>
                <strong>{c.username}</strong>
                {parent && <span className="chat-muted"> replying to {parent.username}</span>}:{' '}
                {c.body}{' '}
                {canComment && (
                  <button type="button" className="link-button" onClick={() => setReplyTo(c)}>
                    Reply
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canComment && (
        <form className="comment-form" onSubmit={onSubmit}>
          {replyTo && (
            <p className="chat-muted">
              Replying to {replyTo.username}{' '}
              <button type="button" className="link-button" onClick={() => setReplyTo(null)}>
                Cancel
              </button>
            </p>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a comment"
            maxLength={2000}
          />
          <button type="submit" disabled={busy || !draft.trim()}>
            Comment
          </button>
          {error && <p className="error">{error}</p>}
        </form>
      )}
    </article>
  )
}