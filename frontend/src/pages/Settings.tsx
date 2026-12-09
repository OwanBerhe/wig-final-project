import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { getTheme, setTheme } from '../theme'
import type { Theme } from '../theme'
import { api, uploadFile } from '../api'
import { AVATAR, BANNER, compressImage } from '../imageCompress'
import { useAuth } from '../AuthContext'
import type { User } from '../AuthContext'
import PlaceLookup from '../PlaceLookup'
import { Avatar, Icon } from '../ui'

const ROLE_LABELS: Record<string, string> = {
  concert_goer: 'Concert goer',
  artist: 'Artist',
  venue_owner: 'Venue owner',
}

// Settings: your profile (handle, banner, picture, location, bio, history),
// appearance (light / dark) and account.
export default function Settings() {
  const { user } = useAuth()
  const [deleted, setDeleted] = useState(false)
  if (deleted) return <Navigate to="/" replace />
  if (!user) return <Navigate to="/login" replace />
  // key: new form if a different account signs in
  return <SettingsForm key={user.user_id} user={user} onDeleted={() => setDeleted(true)} />
}

function SettingsForm({ user, onDeleted }: { user: User; onDeleted: () => void }) {
  const { setProfile } = useAuth()

  const [location, setLocation] = useState(user.location ?? '')
  const [bio, setBio] = useState(user.bio ?? '')
  const [showHistory, setShowHistory] = useState(user.show_history ?? true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Pictures save straight away when picked
  async function savePicture(field: 'avatar_upload_id' | 'banner_upload_id', uploadId: number | null) {
    setProfile(await api<User>('/users/me', { method: 'PUT', body: JSON.stringify({ [field]: uploadId }) }))
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      setProfile(
        await api<User>('/users/me', {
          method: 'PUT',
          body: JSON.stringify({ location, bio, show_history: showHistory }),
        })
      )
      setSaved(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-page">
      <div className="page-head">
        <div>
          <span className="eyebrow">{ROLE_LABELS[user.role] ?? user.role}</span>
          <h1>Settings</h1>
          <p>{user.email}</p>
        </div>
        <div className="actions">
          <Link to={`/users/${user.user_id}`} className="button">
            <Icon name="user" /> View profile
          </Link>
        </div>
      </div>

      <HandleForm user={user} />

      <section className="card">
        <span className="eyebrow">Banner</span>
        <ImagePicker
          kind="banner"
          current={user.banner_url}
          onPicked={(id) => savePicture('banner_upload_id', id)}
          preview={(src) =>
            src ? <img className="banner-preview" src={src} alt="" /> : <div className="banner-preview stage alt" />
          }
        />
      </section>

      <section className="card">
        <span className="eyebrow">Profile picture</span>
        <ImagePicker
          kind="avatar"
          current={user.avatar_url}
          onPicked={(id) => savePicture('avatar_upload_id', id)}
          preview={(src) => <Avatar name={user.username} size="xl" src={src} />}
        />
      </section>

      <form className="card settings-form" onSubmit={onSave}>
        <span className="eyebrow">About you</span>
        <p>
          <label>
            City or town
            <input
              value={location}
              onChange={(e) => {
                setLocation(e.target.value)
                setSaved(false)
              }}
              placeholder="e.g. Portland, Oregon"
              maxLength={100}
            />
          </label>
        </p>
        <PlaceLookup query={location} buttonLabel="Check place" onSelect={(place) => setLocation(place.label)} />
        <p>
          <label>
            Bio
            <textarea
              value={bio}
              onChange={(e) => {
                setBio(e.target.value)
                setSaved(false)
              }}
              rows={4}
              maxLength={1000}
              placeholder="Favourite venues, bands you'd travel for, your best show ever..."
            />
          </label>
        </p>
        <p>
          <label className="check">
            <input
              type="checkbox"
              checked={showHistory}
              onChange={(e) => {
                setShowHistory(e.target.checked)
                setSaved(false)
              }}
            />
            Show my W.I.G. history (shows I went to and how I rated them) on my profile
          </label>
        </p>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : saved ? 'Saved ✓' : 'Save profile'}
        </button>
      </form>

      <section className="card account-links">
        <span className="eyebrow">Shortcuts</span>
        <Link to="/chat" className="button">
          <Icon name="message" /> Messages
        </Link>
        {(user.role === 'venue_owner' || user.role === 'artist') && (
          <Link to="/bookings" className="button">
            <Icon name="calendar" /> Bookings
          </Link>
        )}
        {user.role === 'venue_owner' && (
          <>
            <Link to="/concerts/new" className="button">
              <Icon name="plus" /> New concert
            </Link>
            <Link to="/venues/new" className="button">
              <Icon name="pin" /> New venue
            </Link>
          </>
        )}
        {user.role === 'artist' && (
          <Link to="/artists/new" className="button">
            <Icon name="music" /> Artist profile
          </Link>
        )}
      </section>

      <AppearanceSettings />

      <DeleteAccount role={user.role} onDeleted={onDeleted} />
    </div>
  )
}

// ---------- Handle (username) ----------

// The handle can be changed once every 15 days; the server enforces it too.
function HandleForm({ user }: { user: User }) {
  const { setProfile } = useAuth()
  const [handle, setHandle] = useState(user.username)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const lockedUntil = user.username_change_available_at ? new Date(user.username_change_available_at) : null
  const locked = lockedUntil !== null && lockedUntil.getTime() > Date.now()
  const changed = handle.trim() !== user.username

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!changed) return
    if (!window.confirm(`Change your handle to "${handle.trim()}"? You won't be able to change it again for 15 days.`)) {
      return
    }
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      setProfile(await api<User>('/users/me', { method: 'PUT', body: JSON.stringify({ username: handle.trim() }) }))
      setSaved(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="card settings-form" onSubmit={onSave}>
      <span className="eyebrow">Handle</span>
      <p>
        <label>
          Your name on WIG
          <input
            value={handle}
            onChange={(e) => {
              setHandle(e.target.value)
              setSaved(false)
            }}
            maxLength={50}
            disabled={locked}
            required
          />
        </label>
      </p>
      <p className="muted">
        {locked
          ? `You can change your handle again on ${lockedUntil!.toLocaleDateString(undefined, { dateStyle: 'long' })}.`
          : 'You can change your handle once every 15 days.'}
      </p>
      {error && <p className="error">{error}</p>}
      {!locked && (
        <button type="submit" disabled={saving || !changed || !handle.trim()}>
          {saving ? 'Saving...' : saved ? 'Saved ✓' : 'Change handle'}
        </button>
      )}
    </form>
  )
}

// ---------- Appearance ----------

function AppearanceSettings() {
  const [theme, setThemeState] = useState<Theme>(getTheme)

  function choose(next: Theme) {
    setTheme(next)
    setThemeState(next)
  }

  return (
    <section className="card">
      <span className="eyebrow">Appearance</span>
      <p className="muted">Saved on this device.</p>
      <div className="status-picker" role="radiogroup" aria-label="Theme">
        {(['dark', 'light'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={theme === t}
            className={`chip${theme === t ? ' on' : ''}`}
            onClick={() => choose(t)}
          >
            {t === 'dark' ? 'Dark' : 'Light'}
          </button>
        ))}
      </div>
    </section>
  )
}

// pic upload

function ImagePicker({
  kind,
  current,
  onPicked,
  preview,
}: {
  kind: 'avatar' | 'banner'
  current?: string | null
  onPicked: (uploadId: number | null) => Promise<void>
  preview: (src: string | null | undefined) => ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      // Shrunk first: files are stored in the (size-limited) database
      const uploaded = await uploadFile(await compressImage(file, kind === 'avatar' ? AVATAR : BANNER))
      if (uploaded.kind !== 'image') throw new Error('Pick an image file')
      await onPicked(uploaded.upload_id)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function onRemove() {
    setBusy(true)
    setError(null)
    try {
      await onPicked(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`image-picker pick-${kind}`}>
      {preview(current)}
      <div className="actions flush">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={onFile} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="upload" /> {busy ? 'Uploading...' : current ? 'Change' : 'Upload'}
        </button>
        {current && (
          <button type="button" onClick={onRemove} disabled={busy}>
            Remove
          </button>
        )}
        <span className="muted">PNG, JPEG or WebP. Large photos are shrunk automatically.</span>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

//Delete account

function DeleteAccount({ role, onDeleted }: { role: string; onDeleted: () => void }) {
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onDelete(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api('/users/me', { method: 'DELETE', body: JSON.stringify({ password }) })
      // Both updates render together, so the page goes home instead of to /login
      onDeleted()
      logout()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="card danger-zone">
      <span className="eyebrow">Delete account</span>
      <p className="muted">
        This permanently deletes your account, posts, comments, ratings, tickets, messages and uploads
        {role === 'artist' && ', and your artist profile with its audio clips'}
        {role === 'venue_owner' && (
          <>
            , <strong>and every venue you own along with all of their concerts</strong> (including other people's
            tickets, posts and ratings for those shows)
          </>
        )}
        . It cannot be undone.
      </p>
      {!open ? (
        <button type="button" className="danger" onClick={() => setOpen(true)}>
          <Icon name="trash" /> Delete my account
        </button>
      ) : (
        <form onSubmit={onDelete}>
          <p>
            <label>
              Your password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
          </p>
          <p>
            <label>
              Type DELETE to confirm
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} required />
            </label>
          </p>
          {error && <p className="error">{error}</p>}
          <div className="actions flush">
            <button type="button" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button
              type="submit"
              className="button danger-solid"
              disabled={busy || confirmText !== 'DELETE' || !password}
            >
              {busy ? 'Deleting...' : 'Permanently delete account'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
