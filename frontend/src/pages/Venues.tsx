import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { Icon } from '../ui'
import { stageClass } from '../format'

type Venue = {
  venue_id: number
  name: string
  address: string
  city: string
  open_to_talent: boolean
}

export default function Venues() {
  const { user } = useAuth()
  const { data, loading, error } = useApi<Venue[]>('/venues')

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="eyebrow">Community</span>
          <h1>Venues</h1>
          <p>The rooms that make the night.</p>
        </div>
        {user?.role === 'venue_owner' && (
          <div className="actions">
            <Link to="/venues/new" className="button primary">
              <Icon name="plus" /> New venue
            </Link>
          </div>
        )}
      </div>
      {loading && <p className="muted">Loading...</p>}
      {error && <p className="error">Error: {error}</p>}
      {data && data.length === 0 && <div className="empty">No venues yet.</div>}
      <div className="tile-grid">
        {data?.map((v) => (
          <Link className="card tile venue-tile" to={`/venues/${v.venue_id}`} key={v.venue_id}>
            <div className={stageClass(v.venue_id)} />
            <div className="tile-body">
              <h2>{v.name}</h2>
              <p>
                <Icon name="pin" size={14} /> {v.address}, {v.city}
              </p>
              {v.open_to_talent && <span className="pill">Open to talent</span>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}