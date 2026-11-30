import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Artist = {
  artist_id: number
  user_id: number
  name: string
  bio: string | null
  concerts: {
    concert_id: number
    title: string
    date: string
    venue_name: string
    venue_city: string
  }[]
}

export default function ArtistDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data: artist, loading, error } = useApi<Artist>(`/artists/${id}`)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function onDelete() {
    if (!window.confirm('Delete this artist profile?')) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api(`/artists/${id}`, { method: 'DELETE' })
      navigate('/artists')
    } catch (err) {
      setDeleteError((err as Error).message)
      setDeleting(false)
    }
  }

  if (loading) return <p>Loading...</p>
  if (error) return <p className="error">Error: {error}</p>
  if (!artist) return <p>Artist not found.</p>

  const isOwner = user?.user_id === artist.user_id

  return (
    <div>
      <h1>{artist.name}</h1>
      <div className="card">
        <p>{artist.bio || 'No bio yet.'}</p>
      </div>
      {isOwner && (
        <p>
          <Link to={`/artists/${artist.artist_id}/edit`}>Edit</Link>{' '}
          <button type="button" onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </p>
      )}
      {deleteError && <p className="error">{deleteError}</p>}

      <h2>Concerts</h2>
      {artist.concerts.length === 0 && <p>No concerts yet.</p>}
      {artist.concerts.map((c) => (
        <div className="card" key={c.concert_id}>
          <h3>
            <Link to={`/concerts/${c.concert_id}`}>{c.title}</Link>
          </h3>
          <p>
            {new Date(c.date).toLocaleString()} · {c.venue_name}, {c.venue_city}
          </p>
        </div>
      ))}
    </div>
  )
}