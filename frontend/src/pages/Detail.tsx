import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, uploadFile } from '../api'
import { POST_PHOTO, compressImage } from '../imageCompress'
import { useAuth } from '../AuthContext'
import { useChatSocket } from '../useChatSocket'
import type { LiveMessage, ServerEvent } from '../useChatSocket'
import { Avatar, Icon } from '../ui'
import { Reactions } from '../Reactions'
import type { ReactionSummary } from '../Reactions'
import { friendlyWhen, price, stageClass, timeAgo } from '../format'

type Concert = {
  concert_id: number
  title: string
  date: string
  ticket_price: string
  venue_id: number
  owner_id: number
  venue_name: string
  venue_city: string
  artists: { artist_id: number; name: string; avatar_url: string | null }[]
}

type Social = {
  rating_average: number | null
  rating_count: number
  my_rating: number | null
  tickets_sold: number
  has_ticket: boolean
  has_started: boolean
  can_rate: boolean
  status_counts: Record<WigStatus, number>
  my_status: WigStatus | null
  live_chat_open: boolean
  can_read_live_chat: boolean
  can_live_chat: boolean
  can_add_photo: boolean
}

type WigStatus = 'going' | 'maybe' | 'not_going'

const STATUS_OPTIONS: { value: WigStatus; label: string }[] = [
  { value: 'going', label: 'Going' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'not_going', label: 'Not going' },
]

type Comment = {
  comment_id: number
  post_id: number
  user_id: number
  username: string
  parent_comment_id: number | null
  body: string
  created_at: string
}

type Post = ReactionSummary & {
  post_id: number
  author_id: number
  author_username: string
  author_avatar_url: string | null
  body: string
  created_at: string
  image_url: string | null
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

  if (result.id !== id) return <p className="muted">Loading...</p>
  if (result.error) return <p className="error">Error: {result.error}</p>
  const { concert } = result
  if (!concert) return <p>Concert not found.</p>

  const isOwner = user?.user_id === concert.owner_id

  return (
    <div>
      <section className={`detail-hero ${stageClass(concert.concert_id)}`}>
        <span className="eyebrow lime">{concert.venue_name} presents</span>
        <h1>{concert.title}</h1>
        <div className="meta-row">
          <span>
            <Icon name="calendar" size={16} /> {friendlyWhen(concert.date)}
          </span>
          <span>
            <Icon name="pin" size={16} />
            <span>
              <Link to={`/venues/${concert.venue_id}`}>{concert.venue_name}</Link>, {concert.venue_city}
            </span>
          </span>
          <span>
            <Icon name="ticket" size={16} /> {price(concert.ticket_price)}
          </span>
        </div>
      </section>

      <div className="detail-layout">
        {/* key resets each section's state when navigating to another concert */}
        <div className="detail-main">
          <ConcertActivity
            key={`s${concert.concert_id}`}
            concertId={concert.concert_id}
            venueOwnerId={concert.owner_id}
          />
        </div>

        <aside className="detail-side">
          <div className="card">
            <span className="eyebrow">Lineup</span>
            {concert.artists.length ? (
              <ul className="people">
                {concert.artists.map((a) => (
                  <li key={a.artist_id}>
                    <Avatar name={a.name} src={a.avatar_url} />
                    <span className="who">
                      <Link to={`/artists/${a.artist_id}`}>{a.name}</Link>
                      <span>Artist</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Lineup to be announced.</p>
            )}
          </div>

          <div className="card">
            <span className="eyebrow">The details</span>
            <ul className="facts">
              <li>
                <span>Date</span>
                <span>{new Date(concert.date).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
              </li>
              <li>
                <span>Doors</span>
                <span>{new Date(concert.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
              </li>
              <li>
                <span>Venue</span>
                <span>
                  <Link to={`/venues/${concert.venue_id}`}>{concert.venue_name}</Link>
                </span>
              </li>
              <li>
                <span>City</span>
                <span>{concert.venue_city}</span>
              </li>
              <li>
                <span>Tickets</span>
                <span>{price(concert.ticket_price)}</span>
              </li>
            </ul>
          </div>

          {isOwner && (
            <div className="card">
              <span className="eyebrow">You run this show</span>
              <div className="actions flush">
                <Link to={`/concerts/${concert.concert_id}/edit`} className="button">
                  Edit
                </Link>
                <button type="button" className="danger" onClick={onDelete} disabled={deleting}>
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
              {deleteError && <p className="error">{deleteError}</p>}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

// ---------- Rating, ticket, WIG? status and live chat ----------

// Loads the concert's social summary once and shares it, so buying a ticket
// unlocks the live chat straight away.
function ConcertActivity({ concertId, venueOwnerId }: { concertId: number; venueOwnerId: number }) {
  const { token } = useAuth()
  const [social, setSocial] = useState<Social | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Social>(`/concerts/${concertId}/social`)
      .then(setSocial)
      .catch((e: Error) => setError(e.message))
  }, [concertId, token])

  if (!social) return error ? <p className="error">{error}</p> : null
  return (
    <>
      <SocialBar concertId={concertId} social={social} onChange={setSocial} />
      {token && social.can_read_live_chat ? (
        <LiveChat concertId={concertId} canSend={social.can_live_chat} hasStarted={social.has_started} />
      ) : (
        <LockedLiveChat signedIn={!!token} />
      )}
      <Posts concertId={concertId} canAddPhoto={social.can_add_photo} venueOwnerId={venueOwnerId} />
    </>
  )
}

function SocialBar({
  concertId,
  social,
  onChange,
}: {
  concertId: number
  social: Social
  onChange: (s: Social) => void
}) {
  const { token } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function act(method: string, path: string, body?: object) {
    setBusy(true)
    setError(null)
    try {
      onChange(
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

  // Clicking your current status again clears it
  function setStatus(value: WigStatus) {
    if (social.my_status === value) act('DELETE', '/status')
    else act('PUT', '/status', { status: value })
  }

  // Why a signed-in user can't rate yet (ratings need a ticket and a show that has started)
  let rateHint: string | null = null
  if (!social.can_rate) {
    if (!social.has_started) {
      rateHint = social.has_ticket
        ? 'You can rate this show once it starts.'
        : 'Get a ticket to rate this show once it starts.'
    } else {
      rateHint = 'Only people who had a ticket can rate this show.'
    }
  }

  return (
    <div className="card social-bar">
      <div>
        <span className="eyebrow">Was it good?</span>
        {social.rating_average === null ? (
          <p className="muted">No ratings yet.</p>
        ) : (
          <div className="big-score">
            <Icon name="star" className="star-icon" size={24} />
            <strong>{social.rating_average}</strong>
            <span>
              / 5 · {social.rating_count} verified{' '}
              {social.rating_count === 1 ? 'attendee' : 'attendees'}
            </span>
          </div>
        )}
        {token && rateHint && <p className="chat-muted">{rateHint}</p>}
        {token && social.can_rate && (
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
        <span className="eyebrow">{social.has_started ? 'The crowd' : 'Tickets'}</span>
        <div className="big-score">
          <strong>{social.tickets_sold}</strong>
          <span>{social.has_started ? 'attended' : 'going'}</span>
        </div>
        {token && social.has_started && social.has_ticket && <p>You were there.</p>}
        {token &&
          !social.has_started &&
          (social.has_ticket ? (
            <p>
              You have a ticket.{' '}
              <button type="button" onClick={() => act('DELETE', '/ticket')} disabled={busy}>
                Cancel ticket
              </button>
            </p>
          ) : (
            <p>
              <button type="button" className="button primary" onClick={() => act('POST', '/ticket')} disabled={busy}>
                I'm in <Icon name="plus" size={16} />
              </button>
            </p>
          ))}
      </div>

      <div>
        <span className="eyebrow">WIG? status</span>
        <p className="chat-muted">
          {social.status_counts.going} going · {social.status_counts.maybe} maybe
        </p>
        {token && !social.has_started && (
          <div className="status-picker" role="group" aria-label="Will you go?">
            {STATUS_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`chip${social.my_status === o.value ? ' on' : ''}`}
                aria-pressed={social.my_status === o.value}
                onClick={() => setStatus(o.value)}
                disabled={busy}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!token && (
        <p className="chat-muted">
          <Link to="/login">Log in</Link> to rate, get a ticket or say if you're going.
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

// ---------- Live chat ----------

// Shown instead of the chat to people without a ticket (or not signed in)
function LockedLiveChat({ signedIn }: { signedIn: boolean }) {
  return (
    <section>
      <h2 className="section-title">Live chat</h2>
      <div className="card">
        <p className="chat-muted">
          {signedIn ? (
            'Live chat is for people with a ticket. Get one to join the conversation at the show.'
          ) : (
            <>
              <Link to="/login">Log in</Link> and get a ticket to join the live chat.
            </>
          )}
        </p>
      </div>
    </section>
  )
}

// Ticket holders can always read; sending works from an hour before the show until it's over
function LiveChat({
  concertId,
  canSend,
  hasStarted,
}: {
  concertId: number
  canSend: boolean
  hasStarted: boolean
}) {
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
      <h2 className="section-title">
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
        {!canSend ? (
          <p className="chat-muted">
            {hasStarted
              ? 'The show is over, so the live chat is closed.'
              : 'Live chat opens an hour before the show.'}
          </p>
        ) : token ? (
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

function Posts({
  concertId,
  canAddPhoto,
  venueOwnerId,
}: {
  concertId: number
  canAddPhoto: boolean
  venueOwnerId: number
}) {
  const { token, user } = useAuth()
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The photo, already shrunk, plus a preview URL for it
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api<Post[]>(`/concerts/${concertId}/posts`)
      .then(setPosts)
      .catch((e: Error) => setError(e.message))
  }, [concertId, token])

  // Free the preview's memory when it's replaced or the page closes
  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo.preview)
    }
  }, [photo])

  async function onPickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const blob = await compressImage(file, POST_PHOTO)
      setPhoto({ blob, preview: URL.createObjectURL(blob) })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function onPost(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body && !photo) return
    setBusy(true)
    setError(null)
    try {
      const image = photo ? await uploadFile(photo.blob) : null
      const post = await api<Post>(`/concerts/${concertId}/posts`, {
        method: 'POST',
        body: JSON.stringify({ body, image_upload_id: image?.upload_id }),
      })
      setPosts((prev) => [post, ...(prev ?? [])])
      setDraft('')
      setPhoto(null)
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

  function removePost(postId: number) {
    setPosts((prev) => prev?.filter((p) => p.post_id !== postId) ?? prev)
  }

  return (
    <section>
      <h2>From the crowd</h2>
      {token ? (
        <form className="post-form" onSubmit={onPost}>
          {photo && (
            <div className="post-photo-preview">
              <img src={photo.preview} alt="Your photo" />
              <button type="button" className="link-button" onClick={() => setPhoto(null)} disabled={busy}>
                Remove photo
              </button>
            </div>
          )}
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={photo ? 'Add a caption (optional)' : 'Was it good? Write a post'}
            rows={3}
            maxLength={2000}
          />
          <div className="actions flush">
            {canAddPhoto && (
              <>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={onPickPhoto}
                />
                <button type="button" onClick={() => photoInput.current?.click()} disabled={busy}>
                  <Icon name="upload" /> {photo ? 'Change photo' : 'Add photo'}
                </button>
              </>
            )}
            <button type="submit" disabled={busy || (!draft.trim() && !photo)}>
              {busy ? 'Posting...' : 'Post'}
            </button>
          </div>
          {!canAddPhoto && (
            <p className="chat-muted">People with a ticket can add photos once the show starts.</p>
          )}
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
        <PostCard
          key={p.post_id}
          post={p}
          canComment={!!token}
          canDelete={!!user && (user.user_id === p.author_id || user.user_id === venueOwnerId)}
          onComment={(c) => addComment(p.post_id, c)}
          onDeleted={() => removePost(p.post_id)}
        />
      ))}
    </section>
  )
}

function PostCard({
  post,
  canComment,
  canDelete,
  onComment,
  onDeleted,
}: {
  post: Post
  canComment: boolean
  canDelete: boolean
  onComment: (c: Comment) => void
  onDeleted: () => void
}) {
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const byId = new Map(post.comments.map((c) => [c.comment_id, c]))

  async function onDelete() {
    if (!window.confirm('Delete this post?')) return
    setBusy(true)
    setError(null)
    try {
      await api(`/posts/${post.post_id}`, { method: 'DELETE' })
      onDeleted()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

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
      <div className="post-head">
        <Avatar name={post.author_username} src={post.author_avatar_url} />
        <span className="who">
          <strong>{post.author_username}</strong>
          <span>{timeAgo(post.created_at)}</span>
        </span>
        {canDelete && (
          <button type="button" className="link-button post-delete" onClick={onDelete} disabled={busy}>
            Delete
          </button>
        )}
      </div>
      {post.image_url && (
        <img className="post-image" src={post.image_url} alt={post.body || `Photo by ${post.author_username}`} loading="lazy" />
      )}
      {post.body && <p className="post-body">{post.body}</p>}
      <Reactions postId={post.post_id} initial={post} />
      {error && !canComment && <p className="error">{error}</p>}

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