import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../AuthContext'
import type { Booking, BookingStatus } from '../BookingRequest'
import { friendlyWhen, timeAgo } from '../format'
import { Icon } from '../ui'

const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
}

export default function Bookings() {
  const { token, user } = useAuth()
  const [bookings, setBookings] = useState<Booking[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    api<Booking[]>('/bookings')
      .then(setBookings)
      .catch((e: Error) => setError(e.message))
  }, [token])

  if (!token || !user) {
    return (
      <p>
        Please <Link to="/login">log in</Link> to see your bookings.
      </p>
    )
  }

  function replace(updated: Booking) {
    setBookings((prev) => prev?.map((b) => (b.booking_id === updated.booking_id ? updated : b)) ?? prev)
  }

  const all = bookings ?? []
  const groups: { title: string; items: Booking[]; empty: string }[] = [
    {
      title: 'Needs your answer',
      items: all.filter((b) => b.can_respond),
      empty: 'Nothing waiting on you.',
    },
    {
      title: 'Waiting on them',
      items: all.filter((b) => b.status === 'pending' && !b.can_respond),
      empty: 'No open requests.',
    },
    {
      title: 'Accepted',
      items: all.filter((b) => b.status === 'accepted'),
      empty: 'No accepted bookings yet.',
    },
    {
      title: 'Closed',
      items: all.filter((b) => b.status === 'declined' || b.status === 'cancelled'),
      empty: '',
    },
  ]

  const hint =
    user.role === 'artist'
      ? 'Find a venue that is open to talent and ask to play there.'
      : user.role === 'venue_owner'
        ? 'Open an artist’s page to invite them to play at your venue.'
        : 'Bookings are for artists and venue owners.'

  return (
    <div>
      <span className="eyebrow">Bookings</span>
      <h1>Your bookings</h1>
      <p className="muted">
        {hint}{' '}
        {user.role === 'artist' && <Link to="/venues">Browse venues</Link>}
        {user.role === 'venue_owner' && <Link to="/artists">Browse artists</Link>}
      </p>
      {error && <p className="error">{error}</p>}
      {bookings === null && !error && <p className="muted">Loading...</p>}
      {bookings &&
        groups.map((g) =>
          g.items.length === 0 && !g.empty ? null : (
            <section key={g.title}>
              <div className="section-rule">
                <span className="eyebrow">{g.title}</span>
              </div>
              {g.items.length === 0 ? (
                <p className="muted">{g.empty}</p>
              ) : (
                g.items.map((b) => <BookingCard key={b.booking_id} booking={b} onChange={replace} />)
              )}
            </section>
          )
        )}
    </div>
  )
}

function BookingCard({ booking: b, onChange }: { booking: Booking; onChange: (b: Booking) => void }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function setStatus(status: BookingStatus) {
    if (status === 'cancelled' && !window.confirm('Cancel this booking?')) return
    setBusy(true)
    setError(null)
    try {
      onChange(await api<Booking>(`/bookings/${b.booking_id}`, { method: 'PATCH', body: JSON.stringify({ status }) }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Opens (or reuses) the direct message thread with the other side
  async function message() {
    setBusy(true)
    setError(null)
    try {
      const c = await api<{ conversation_id: number }>('/conversations', {
        method: 'POST',
        body: JSON.stringify({ user_ids: [b.other_user_id] }),
      })
      navigate(`/chat/${c.conversation_id}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const fromThem = b.initiated_by !== b.my_side
  const headline =
    b.my_side === 'venue' ? (
      <>
        <Link to={`/artists/${b.artist_id}`}>{b.artist_name}</Link> at {b.venue_name}
      </>
    ) : (
      <>
        You at <Link to={`/venues/${b.venue_id}`}>{b.venue_name}</Link>, {b.venue_city}
      </>
    )

  return (
    <article className="card booking-card">
      <div className="booking-head">
        <strong>{headline}</strong>
        <span className={`pill booking-${b.status}`}>{STATUS_LABELS[b.status]}</span>
      </div>
      <p className="chat-muted">
        {fromThem ? 'They' : 'You'} {b.initiated_by === 'venue' ? 'invited' : 'asked'} · {timeAgo(b.created_at)}
      </p>
      <ul className="facts">
        <li>
          <span>Proposed date</span>
          <span>{b.proposed_date ? friendlyWhen(b.proposed_date) : 'Open'}</span>
        </li>
        <li>
          <span>Pay</span>
          <span>{b.pay_terms ?? 'To discuss'}</span>
        </li>
      </ul>
      {b.message && <p className="booking-message">“{b.message}”</p>}

      <div className="actions flush">
        {b.can_respond && (
          <>
            <button type="button" className="button primary" onClick={() => setStatus('accepted')} disabled={busy}>
              Accept
            </button>
            <button type="button" onClick={() => setStatus('declined')} disabled={busy}>
              Decline
            </button>
          </>
        )}
        {b.can_create_concert && (
          <Link to={`/concerts/new?booking=${b.booking_id}`} className="button primary">
            <Icon name="plus" /> Schedule the show
          </Link>
        )}
        {b.concert_id && (
          <Link to={`/concerts/${b.concert_id}`} className="button">
            <Icon name="ticket" /> {b.concert_title ?? 'View show'}
          </Link>
        )}
        <button type="button" onClick={message} disabled={busy}>
          <Icon name="message" /> Message
        </button>
        {b.can_cancel && !b.can_respond && (
          <button type="button" className="danger" onClick={() => setStatus('cancelled')} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
      {b.status === 'accepted' && !b.concert_id && b.my_side === 'artist' && (
        <p className="chat-muted">Accepted. The venue will schedule the show.</p>
      )}
      {error && <p className="error">{error}</p>}
    </article>
  )
}
