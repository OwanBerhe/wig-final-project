import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { EventRow, Icon } from '../ui'
import { BookingRequestForm } from '../BookingRequest'
import { FollowButton } from '../FollowButton'
import type { FollowSummary } from '../FollowButton'
import { price, stageClass } from '../format'

type Venue = {
  venue_id: number
  owner_id: number
  name: string
  address: string
  city: string
  open_to_talent: boolean
  latitude: string | null
  longitude: string | null
  concerts: { concert_id: number; title: string; date: string; ticket_price: string }[]
} & FollowSummary

export default function VenueDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data: venue, loading, error } = useApi<Venue>(`/venues/${id}`)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function onDelete() {
    if (!window.confirm('Delete this venue and all of its concerts?')) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api(`/venues/${id}`, { method: 'DELETE' })
      navigate('/venues')
    } catch (err) {
      setDeleteError((err as Error).message)
      setDeleting(false)
    }
  }

  if (loading) return <p className="muted">Loading...</p>
  if (error) return <p className="error">Error: {error}</p>
  if (!venue) return <p>Venue not found.</p>

  const isOwner = user?.user_id === venue.owner_id

  return (
    <div>
      <section className={`detail-hero ${stageClass(venue.venue_id)}`}>
        <span className="eyebrow lime">Venue</span>
        <h1>{venue.name}</h1>
        <div className="meta-row">
          <span>
            <Icon name="pin" size={16} /> {venue.address}, {venue.city}
          </span>
          {venue.open_to_talent && <span className="pill">Open to talent</span>}
        </div>
        {!isOwner && (
          <FollowButton
            key={venue.venue_id}
            kind="venue"
            id={venue.venue_id}
            initial={{ follower_count: venue.follower_count, is_following: venue.is_following }}
          />
        )}
      </section>

      <div className="detail-layout">
        <div className="detail-main">
          <div className="section-rule flush">
            <span className="eyebrow">Shows here</span>
          </div>
          {venue.concerts.length === 0 && <div className="empty">No concerts scheduled.</div>}
          <ul className="event-list boxed">
            {venue.concerts.map((c, i) => (
              <li key={c.concert_id}>
                <EventRow concert={c} index={i} side={price(c.ticket_price)} />
              </li>
            ))}
          </ul>
        </div>

        <aside className="detail-side">
          <div className="card">
            <span className="eyebrow">The room</span>
            <ul className="facts">
              <li>
                <span>Address</span>
                <span>{venue.address}</span>
              </li>
              <li>
                <span>City</span>
                <span>{venue.city}</span>
              </li>
              <li>
                <span>Open to talent</span>
                <span>{venue.open_to_talent ? 'Yes' : 'No'}</span>
              </li>
              {venue.latitude !== null && venue.longitude !== null && (
                <li>
                  <span>Coordinates</span>
                  <span>
                    {Number(venue.latitude).toFixed(3)}, {Number(venue.longitude).toFixed(3)}
                  </span>
                </li>
              )}
            </ul>
          </div>
          {user?.role === 'artist' && !isOwner && (
            <div className="card">
              <span className="eyebrow">Play here</span>
              {venue.open_to_talent ? (
                <BookingRequestForm venues={[venue]} submitLabel="Ask to play here" />
              ) : (
                <p className="muted">This venue isn't taking requests from artists right now.</p>
              )}
            </div>
          )}
          {isOwner && (
            <div className="card">
              <span className="eyebrow">You run this venue</span>
              <div className="actions flush">
                <Link to="/concerts/new" className="button primary">
                  <Icon name="plus" /> New concert
                </Link>
                <Link to={`/venues/${venue.venue_id}/edit`} className="button">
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