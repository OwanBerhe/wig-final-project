import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { Avatar, EventRow } from '../ui'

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

  if (loading) return <p className="muted">Loading...</p>
  if (error) return <p className="error">Error: {error}</p>
  if (!artist) return <p>Artist not found.</p>

  const isOwner = user?.user_id === artist.user_id

  return (
    <div>
      <div className="profile-head">
        <Avatar name={artist.name} size="lg" />
        <div>
          <span className="eyebrow lime">Artist</span>
          <h1>{artist.name}</h1>
          <p>{artist.concerts.length} {artist.concerts.length === 1 ? 'show' : 'shows'} on Was It Good?</p>
        </div>
      </div>
      <div className="card">
        <span className="eyebrow">About</span>
        <p>{artist.bio || 'No bio yet.'}</p>
      </div>
      {isOwner && (
        <div className="actions">
          <Link to={`/artists/${artist.artist_id}/edit`} className="button">
            Edit profile
          </Link>
          <button type="button" className="danger" onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      )}
      {deleteError && <p className="error">{deleteError}</p>}

      <div className="section-rule">
        <span className="eyebrow">Shows</span>
      </div>
      {artist.concerts.length === 0 && <div className="empty">No concerts yet.</div>}
      <ul className="event-list boxed">
        {artist.concerts.map((c, i) => (
          <li key={c.concert_id}>
            <EventRow concert={c} index={i} />
          </li>
        ))}
      </ul>
    </div>
  )
}