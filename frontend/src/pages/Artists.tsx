import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Artist = {
  artist_id: number
  name: string
  bio: string | null
}

export default function Artists() {
  const { token } = useAuth()
  const { data, loading, error } = useApi<Artist[]>('/artists')

  return (
    <div>
      <h1>Artists</h1>
      {token && (
        <p>
          <Link to="/artists/new">New artist profile</Link>
        </p>
      )}
      {loading && <p>Loading...</p>}
      {error && <p className="error">Error: {error}</p>}
      {data && data.length === 0 && <p>No artists yet.</p>}
      {data?.map((a) => (
        <div className="card" key={a.artist_id}>
          <h2>
            <Link to={`/artists/${a.artist_id}`}>{a.name}</Link>
          </h2>
          {a.bio && <p>{a.bio}</p>}
        </div>
      ))}
    </div>
  )
}