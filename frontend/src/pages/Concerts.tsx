import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Concert = {
  concert_id: number
  title: string
  date: string
  ticket_price: string
  venue_name: string
  venue_city: string
}

export default function Concerts() {
  const { token } = useAuth()
  const { data, loading, error } = useApi<Concert[]>('/concerts')

  return (
    <div>
      <h1>Concerts</h1>
      {token && (
        <p>
          <Link to="/concerts/new">New concert</Link>
        </p>
      )}
      {loading && <p>Loading...</p>}
      {error && <p className="error">Error: {error}</p>}
      {data && data.length === 0 && <p>No concerts yet.</p>}
      {data?.map((c) => (
        <div className="card" key={c.concert_id}>
          <h2>
            <Link to={`/concerts/${c.concert_id}`}>{c.title}</Link>
          </h2>
          <p>
            {new Date(c.date).toLocaleString()} · {c.venue_name}, {c.venue_city} · $
            {c.ticket_price}
          </p>
        </div>
      ))}
    </div>
  )
}