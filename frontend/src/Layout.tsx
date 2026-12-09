import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { Avatar, Icon } from './ui'
import type { IconName } from './ui'

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Was It Good? home">
      WIG<span className="logo-q">?</span>
    </Link>
  )
}

export default function Layout() {
  const { token, user } = useAuth()
  const { pathname } = useLocation()

  // Mobile tabs. "Community" is messages when signed in, artists otherwise.
  const tabs: { to: string; label: string; icon: IconName; end?: boolean }[] = [
    { to: '/', label: 'Home', icon: 'home', end: true },
    { to: '/search', label: 'Explore', icon: 'compass' },
    { to: '/concerts', label: 'Events', icon: 'ticket' },
    token
      ? { to: '/chat', label: 'Community', icon: 'users' }
      : { to: '/artists', label: 'Community', icon: 'users' },
    user
      ? { to: `/users/${user.user_id}`, label: 'Profile', icon: 'user' }
      : { to: '/login', label: 'Log in', icon: 'user' },
  ]

  const showFab =
    user?.role === 'venue_owner' && !/\/(new|edit)$/.test(pathname) && !pathname.startsWith('/chat')

  return (
    <div className="app">
      <header className="topnav">
        <div className="topnav-inner">
          <div>
            <Logo />
          </div>
          <nav className="topnav-links" aria-label="Main">
            <NavLink to="/" end>
              Discover
            </NavLink>
            <NavLink to="/concerts">Events</NavLink>
            <NavLink to="/artists">Artists</NavLink>
            <NavLink to="/venues">Venues</NavLink>
            {token && <NavLink to="/chat">Messages</NavLink>}
            {(user?.role === 'artist' || user?.role === 'venue_owner') && <NavLink to="/bookings">Bookings</NavLink>}
          </nav>
          <div className="topnav-right">
            <Link to="/search" className="icon-link" aria-label="Search">
              <Icon name="search" size={20} />
            </Link>
            {user ? (
              <ProfileMenu />
            ) : (
              <Link to="/login" className="button primary">
                Log in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="content">
        <Outlet />
      </main>

      {showFab && (
        <Link to="/concerts/new" className="fab" aria-label="Create a concert">
          <Icon name="plus" size={18} />
          <span className="fab-label">Create</span>
        </Link>
      )}

      <nav className="tabbar" aria-label="Main">
        {tabs.map((t) => (
          <NavLink key={t.label} to={t.to} end={t.end}>
            <Icon name={t.icon} size={22} />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

// The avatar button in the nav opens this menu: your profile, settings, log out
function ProfileMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Close when clicking anywhere else or pressing Escape
  useEffect(() => {
    if (!open) return
    function onPointer(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null

  function onLogout() {
    setOpen(false)
    logout()
    navigate('/')
  }

  const close = () => setOpen(false)

  return (
    <div className="profile-menu" ref={ref}>
      <button
        type="button"
        className="user-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={user.username} size="sm" src={user.avatar_url} />
        <span className="user-name">{user.username}</span>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          <Link to={`/users/${user.user_id}`} role="menuitem" onClick={close}>
            <Icon name="user" size={16} /> Profile
          </Link>
          <Link to="/settings" role="menuitem" onClick={close}>
            <Icon name="compass" size={16} /> Settings
          </Link>
          {(user.role === 'artist' || user.role === 'venue_owner') && (
            <Link to="/bookings" role="menuitem" onClick={close}>
              <Icon name="calendar" size={16} /> Bookings
            </Link>
          )}
          <button type="button" role="menuitem" onClick={onLogout}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
