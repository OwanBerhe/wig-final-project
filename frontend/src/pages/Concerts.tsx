import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { EventRow, Icon } from '../ui'
import { price } from '../format'

type Concert = {
  concert_id: number
  title: string
  date: string
  ticket_price: string
  venue_name: string
  venue_city: string
}

export default function Concerts() {
  const { user } = useAuth()
  const { data, loading, error } = useApi<Concert[]>('/concerts')
  const [now] = useState(() => Date.now())

  const upcoming = (data ?? []).filter((c) => new Date(c.date).getTime() >= now)
  // Most recent past shows first
  const past = (data ?? []).filter((c) => new Date(c.date).getTime() < now).reverse()

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="eyebrow">Events</span>
          <h1>Concerts</h1>
          <p>Every show on Was It Good?, soonest first.</p>
        </div>
        <div className="actions">
          <Link to="/search" className="button">
            <Icon name="search" /> Search
          </Link>
          {user?.role === 'venue_owner' && (
            <Link to="/concerts/new" className="button primary">
              <Icon name="plus" /> New concert
            </Link>
          )}
        </div>
      </div>

      {loading && <p className="muted">Loading...</p>}
      {error && <p className="error">Error: {error}</p>}

      {data && (
        <>
          <div className="section-rule">
            <span className="eyebrow">Coming up</span>
          </div>
          {upcoming.length === 0 ? (
            <div className="empty">No upcoming concerts yet.</div>
          ) : (
            <ul className="event-list boxed">
              {upcoming.map((c, i) => (
                <li key={c.concert_id}>
                  <EventRow concert={c} index={i} side={price(c.ticket_price)} />
                </li>
              ))}
            </ul>
          )}

          {past.length > 0 && (
            <>
              <div className="section-rule">
                <span className="eyebrow">Was it good? Rate past shows</span>
              </div>
              <ul className="event-list boxed">
                {past.map((c) => (
                  <li key={c.concert_id}>
                    <EventRow concert={c} index={0} side="Rate it" />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}
