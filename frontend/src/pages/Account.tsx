import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { Avatar, Icon } from '../ui'

const ROLE_LABELS: Record<string, string> = {
  concert_goer: 'Concert goer',
  artist: 'Artist',
  venue_owner: 'Venue owner',
}

export default function Account() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  if (!user) return <Navigate to="/login" replace />

  function onLogout() {
    logout()
    navigate('/')
  }

  return (
    <div className="form-page">
      <div className="profile-head">
        <Avatar name={user.username} size="lg" />
        <div>
          <span className="eyebrow">{ROLE_LABELS[user.role] ?? user.role}</span>
          <h1>{user.username}</h1>
          <p>{user.email}</p>
        </div>
      </div>

      <div className="card account-links">
        <Link to="/chat" className="button">
          <Icon name="message" /> Messages
        </Link>
        {user.role === 'venue_owner' && (
          <>
            <Link to="/concerts/new" className="button primary">
              <Icon name="plus" /> New concert
            </Link>
            <Link to="/venues/new" className="button">
              <Icon name="pin" /> New venue
            </Link>
          </>
        )}
        {user.role === 'artist' && (
          <Link to="/artists/new" className="button primary">
            <Icon name="music" /> Create artist profile
          </Link>
        )}
        <button type="button" className="danger" onClick={onLogout}>
          Log out
        </button>
      </div>
    </div>
  )
}
