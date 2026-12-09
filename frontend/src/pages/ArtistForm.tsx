import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, uploadFile } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { GENRE_SUGGESTIONS, LINK_PLATFORMS } from '../format'
import { Icon } from '../ui'

type ArtistLink = { platform: string; url: string }
type Track = { track_id: number; title: string; url: string }

type Artist = {
  artist_id: number
  user_id: number
  name: string
  bio: string | null
  genre: string | null
  act_type: 'solo' | 'band' | null
  links: ArtistLink[]
  tracks: Track[]
}

const MAX_LINKS = 8
const MAX_TRACKS = 10

export default function ArtistForm() {
  const { id } = useParams()
  const { token, user } = useAuth()
  const existing = useApi<Artist>(id ? `/artists/${id}` : null)

  if (!token) {
    return (
      <p>
        Please <Link to="/login">log in</Link> to continue.
      </p>
    )
  }
  if (id && existing.loading) return <p className="muted">Loading...</p>
  if (id && existing.error) return <p className="error">Error: {existing.error}</p>
  if (id && existing.data && existing.data.user_id !== user?.user_id) {
    return <p className="error">You do not own this artist profile.</p>
  }

  return (
    <div className="form-page wide">
      <span className="eyebrow">Artist profile</span>
      <h1>{id ? 'Edit artist' : 'New artist profile'}</h1>
      <Fields key={id ?? 'new'} id={id} initial={id ? existing.data : undefined} />
      {id && existing.data && <Tracks artistId={existing.data.artist_id} initial={existing.data.tracks} />}
    </div>
  )
}

function Fields({ id, initial }: { id?: string; initial?: Artist }) {
  const navigate = useNavigate()
  const [name, setName] = useState(initial?.name ?? '')
  const [genre, setGenre] = useState(initial?.genre ?? '')
  const [actType, setActType] = useState<'' | 'solo' | 'band'>(initial?.act_type ?? '')
  const [bio, setBio] = useState(initial?.bio ?? '')
  const [links, setLinks] = useState<ArtistLink[]>(initial?.links.map(({ platform, url }) => ({ platform, url })) ?? [])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function updateLink(i: number, change: Partial<ArtistLink>) {
    setLinks((prev) => prev.map((l, j) => (j === i ? { ...l, ...change } : l)))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const body = JSON.stringify({
      name,
      bio,
      genre,
      act_type: actType || null,
      // Skip rows left empty
      links: links.filter((l) => l.url.trim()),
    })
    try {
      if (id) {
        await api(`/artists/${id}`, { method: 'PUT', body })
        navigate(`/artists/${id}`)
      } else {
        const created = await api<{ artist_id: number }>('/artists', { method: 'POST', body })
        navigate(`/artists/${created.artist_id}`)
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <p>
        <label>
          Artist or band name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
      </p>
      <p className="row-2">
        <label>
          Genre
          <input
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            maxLength={60}
            list="genre-suggestions"
            placeholder="e.g. Dream pop"
          />
          <datalist id="genre-suggestions">
            {GENRE_SUGGESTIONS.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <span className="field">
          <span className="field-label">Solo act or band?</span>
          <span className="segmented" role="radiogroup" aria-label="Solo act or band">
            {(['solo', 'band'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={actType === t}
                className={actType === t ? 'on' : ''}
                onClick={() => setActType(actType === t ? '' : t)}
              >
                {t === 'solo' ? 'Solo' : 'Band'}
              </button>
            ))}
          </span>
        </span>
      </p>
      <p>
        <label>
          Bio
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={5} maxLength={2000} />
        </label>
      </p>

      <fieldset>
        <legend>Listen &amp; follow links</legend>
        <p className="muted">Add your music platforms and website so fans can find you.</p>
        {links.map((l, i) => (
          <div className="link-row" key={i}>
            <select
              value={l.platform}
              onChange={(e) => updateLink(i, { platform: e.target.value })}
              aria-label="Platform"
            >
              {LINK_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              value={l.url}
              onChange={(e) => updateLink(i, { url: e.target.value })}
              placeholder="https://..."
              maxLength={500}
              aria-label="Link address"
            />
            <button
              type="button"
              onClick={() => setLinks((prev) => prev.filter((_, j) => j !== i))}
              aria-label="Remove link"
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
        {links.length < MAX_LINKS && (
          <button type="button" onClick={() => setLinks((prev) => [...prev, { platform: 'spotify', url: '' }])}>
            <Icon name="plus" /> Add link
          </button>
        )}
      </fieldset>

      {error && <p className="error">{error}</p>}
      <button type="submit" disabled={busy}>
        {busy ? 'Saving...' : id ? 'Save changes' : 'Create profile'}
      </button>
      {!id && <p className="muted">You can add audio clips after the profile is created.</p>}
    </form>
  )
}

// ---------- Audio clips (save immediately, separate from the form above) ----------

function Tracks({ artistId, initial }: { artistId: number; initial: Track[] }) {
  const [tracks, setTracks] = useState(initial)
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  async function onAdd(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const uploaded = await uploadFile(file)
      if (uploaded.kind !== 'audio') throw new Error('Pick an audio file')
      const track = await api<Track>(`/artists/${artistId}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ title, upload_id: uploaded.upload_id }),
      })
      setTracks((prev) => [...prev, track])
      setTitle('')
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(track: Track) {
    if (!window.confirm(`Delete "${track.title}"?`)) return
    setError(null)
    try {
      await api(`/artists/${artistId}/tracks/${track.track_id}`, { method: 'DELETE' })
      setTracks((prev) => prev.filter((t) => t.track_id !== track.track_id))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <section className="card tracks-editor">
      <span className="eyebrow">Audio clips</span>
      <p className="muted">
        Short clips so people can hear what you sound like. MP3, M4A, WAV, OGG or FLAC, up to 8 MB each, {MAX_TRACKS}{' '}
        clips max. These save straight away.
      </p>
      {tracks.length > 0 && (
        <ul className="track-list">
          {tracks.map((t) => (
            <li key={t.track_id}>
              <span className="track-title">{t.title}</span>
              <audio controls preload="none" src={t.url} />
              <button type="button" onClick={() => onDelete(t)} aria-label={`Delete ${t.title}`}>
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tracks.length < MAX_TRACKS && (
        <form className="track-add" onSubmit={onAdd}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Song title"
            maxLength={100}
            required
            aria-label="Song title"
          />
          <input
            ref={fileInput}
            type="file"
            accept="audio/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            required
            aria-label="Audio file"
          />
          <button type="submit" disabled={busy || !file}>
            <Icon name="upload" /> {busy ? 'Uploading...' : 'Add clip'}
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  )
}
