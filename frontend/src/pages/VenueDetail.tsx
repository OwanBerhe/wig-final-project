import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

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
}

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

  if (loading) return <p>Loading...</p>
  if (error) return <p className="error">Error: {error}</p>
  if (!venue) return <p>Venue not found.</p>

  const isOwner = user?.user_id === venue.owner_id

  return (
    <div>
      <h1>{venue.name}</h1>
      <div className="card">
        <p>
          <strong>Address:</strong> {venue.address}, {venue.city}
        </p>
        <p>
          <strong>Open to talent:</strong> {venue.open_to_talent ? 'Yes' : 'No'}
        </p>
        {venue.latitude !== null && venue.longitude !== null && (
          <p>
            <strong>Coordinates:</strong> {venue.latitude}, {venue.longitude}
          </p>
        )}
      </div>
      {isOwner && (
        <p>
          <Link to={`/venues/${venue.venue_id}/edit`}>Edit</Link>{' '}
          <button type="button" onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </p>
      )}
      {deleteError && <p className="error">{deleteError}</p>}

      <h2>Concerts</h2>
      {venue.concerts.length === 0 && <p>No concerts scheduled.</p>}
      {venue.concerts.map((c) => (
        <div className="card" key={c.concert_id}>
          <h3>
            <Link to={`/concerts/${c.concert_id}`}>{c.title}</Link>
          </h3>
          <p>
            {new Date(c.date).toLocaleString()} · ${c.ticket_price}
          </p>
        </div>
      ))}
    </div>
  )
}