import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Venue = {
  venue_id: number
  name: string
  address: string
  city: string
  open_to_talent: boolean
}

export default function Venues() {
  const { token } = useAuth()
  const { data, loading, error } = useApi<Venue[]>('/venues')

  return (
    <div>
      <h1>Venues</h1>
      {token && (
        <p>
          <Link to="/venues/new">New venue</Link>
        </p>
      )}
      {loading && <p>Loading...</p>}
      {error && <p className="error">Error: {error}</p>}
      {data && data.length === 0 && <p>No venues yet.</p>}
      {data?.map((v) => (
        <div className="card" key={v.venue_id}>
          <h2>
            <Link to={`/venues/${v.venue_id}`}>{v.name}</Link>
          </h2>
          <p>
            {v.address}, {v.city}
            {v.open_to_talent && ' · Open to talent'}
          </p>
        </div>
      ))}
    </div>
  )
}