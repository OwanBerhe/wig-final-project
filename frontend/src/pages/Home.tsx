import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../useApi'

type Concert = {
  concert_id: number
  title: string
  date: string
  ticket_price: string
  venue_name: string
  venue_city: string
}

const UPCOMING_LIMIT = 10

export default function Home() {
  const { data, loading, error } = useApi<Concert[]>('/concerts')
  // Read the clock once, when the page opens
  const [now] = useState(() => Date.now())

  // /concerts is sorted by date, so the first future ones are the soonest
  const upcoming = (data ?? [])
    .filter((c) => new Date(c.date).getTime() >= now)
    .slice(0, UPCOMING_LIMIT)

  return (
    <div>
      <h1>Upcoming concerts</h1>
      {loading && <p>Loading...</p>}
      {error && <p className="error">Error: {error}</p>}
      {data && upcoming.length === 0 && (
        <p>
          No upcoming concerts yet. <Link to="/concerts">See all concerts</Link>
        </p>
      )}
      {upcoming.map((c) => (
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
      {upcoming.length > 0 && (
        <p>
          <Link to="/concerts">See all concerts</Link> · <Link to="/search">Search</Link>
        </p>
      )}
    </div>
  )
}
