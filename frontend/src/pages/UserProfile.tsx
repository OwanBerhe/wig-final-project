import { Link, useParams } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { Avatar, EventRow, Icon, ProfileBanner } from '../ui'

type Profile = {
  user_id: number
  username: string
  role: string
  location: string | null
  bio: string | null
  show_history: boolean
  avatar_url: string | null
  banner_url: string | null
  is_me: boolean
  artist: { artist_id: number; name: string } | null
  venues: { venue_id: number; name: string; city: string }[]
  // null when the person keeps their history private
  history:
    | {
        concert_id: number
        title: string
        date: string
        venue_id: number
        venue_name: string
        venue_city: string
        stars: number | null
      }[]
    | null
}

const ROLE_LABELS: Record<string, string> = {
  concert_goer: 'Concert goer',
  artist: 'Artist',
  venue_owner: 'Venue owner',
}

export default function UserProfile() {
  const { id } = useParams()
  const { token } = useAuth()
  const { data: p, loading, error } = useApi<Profile>(`/users/${id}`)

  if (loading) return <p className="muted">Loading...</p>
  if (error) return <p className="error">Error: {error}</p>
  if (!p) return <p>User not found.</p>

  const history = p.history ?? []
  const rated = history.filter((h) => h.stars !== null)
  const avgGiven = rated.length
    ? Math.round((rated.reduce((sum, h) => sum + (h.stars ?? 0), 0) / rated.length) * 10) / 10
    : null
  const venueCount = new Set(history.map((h) => h.venue_id)).size

  return (
    <div>
      <ProfileBanner src={p.banner_url} seed={p.user_id} />
      <div className="profile-top">
        <Avatar name={p.username} size="xl" src={p.avatar_url} />
        <div className="profile-id">
          <span className="eyebrow lime">{ROLE_LABELS[p.role] ?? p.role}</span>
          <h1>{p.username}</h1>
          {p.location && (
            <p className="muted">
              <Icon name="pin" size={14} /> {p.location}
            </p>
          )}
        </div>
        <div className="actions flush">
          {p.is_me ? (
            <Link to="/me" className="button">
              Edit profile
            </Link>
          ) : (
            token && (
              <Link to="/chat" className="button">
                <Icon name="message" /> Message
              </Link>
            )
          )}
          {p.artist && (
            <Link to={`/artists/${p.artist.artist_id}`} className="button primary">
              <Icon name="music" /> Artist page
            </Link>
          )}
        </div>
      </div>

      <div className="detail-layout">
        <div className="detail-main">
          {p.bio && (
            <div className="card">
              <span className="eyebrow">About</span>
              <p className="pre-wrap">{p.bio}</p>
            </div>
          )}

          <div className="section-rule">
            <span className="eyebrow">W.I.G. history</span>
          </div>
          {p.history === null ? (
            <div className="empty">{p.username} keeps their show history private.</div>
          ) : history.length === 0 ? (
            <div className="empty">
              {p.is_me ? "Shows you've had a ticket for will show up here once they start." : 'No shows yet.'}
            </div>
          ) : (
            <ul className="event-list boxed">
              {history.map((h, i) => (
                <li key={h.concert_id}>
                  <EventRow concert={h} index={i} side={h.stars !== null ? `★ ${h.stars}` : 'Not rated'} />
                </li>
              ))}
            </ul>
          )}
          {p.is_me && !p.show_history && (
            <p className="muted">Only you can see this. Turn it on in Edit profile to share it.</p>
          )}
        </div>

        <aside className="detail-side">
          {p.history !== null && (
            <div className="card">
              <span className="eyebrow">By the numbers</span>
              <ul className="facts">
                <li>
                  <span>Shows</span>
                  <span>{history.length}</span>
                </li>
                <li>
                  <span>Venues</span>
                  <span>{venueCount}</span>
                </li>
                <li>
                  <span>Ratings given</span>
                  <span>{rated.length}</span>
                </li>
                <li>
                  <span>Average rating</span>
                  <span>{avgGiven === null ? '–' : `★ ${avgGiven}`}</span>
                </li>
              </ul>
            </div>
          )}
          {p.venues.length > 0 && (
            <div className="card">
              <span className="eyebrow">Runs</span>
              <ul className="people">
                {p.venues.map((v) => (
                  <li key={v.venue_id}>
                    <Avatar name={v.name} />
                    <span className="who">
                      <Link to={`/venues/${v.venue_id}`}>{v.name}</Link>
                      <span>Venue · {v.city}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
