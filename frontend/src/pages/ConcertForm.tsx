import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Venue = { venue_id: number; owner_id: number; name: string; city: string }

type Artist = { artist_id: number; name: string }

type Concert = {
    concert_id: number
    owner_id: number
    title: string
    date: string
    ticket_price: string
    venue_id: number
    artists: Artist[]
}

function toLocalInput(iso: string) {
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ConcertForm() {
    const { id } = useParams()
    const { token, user } = useAuth()

    const venues = useApi<Venue[]>('/venues')
    const artists = useApi<Artist[]>('/artists')
    const existing = useApi<Concert>(id ? `/concerts/${id}` : null)

    if (!token) {
        return (
            <p>
                Please <Link to="/login">log in</Link> to continue.
            </p>
        )
    }
    if (venues.loading || artists.loading || existing.loading) return <p>Loading...</p>
    if (venues.error) return <p className="error">Error: {venues.error}</p>
    if (artists.error) return <p className="error">Error: {artists.error}</p>
    if (id && existing.error) return <p className="error">Error: {existing.error}</p>
    if (id && existing.data && existing.data.owner_id !== user?.user_id) {
        return <p className="error">You do not own this concert's venue.</p>
    }

    const myVenues = (venues.data ?? []).filter((v) => v.owner_id === user?.user_id)
    if (!id && myVenues.length === 0) {
        return (
            <p>
                You need a venue before you can create a concert. <Link to="/venues/new">Create a venue</Link>
            </p>
        )
    }

    return (
        <Fields
            key={existing.data?.concert_id ?? 'new'}
            id={id}
            venues={myVenues}
            artists={artists.data ?? []}
            initial={existing.data}
        />
    )
}

function Fields({
    id,
    venues,
    artists,
    initial,
}: {
    id?: string
    venues: Venue[]
    artists: Artist[]
    initial?: Concert
}) {
    const navigate = useNavigate()
    const [venueId, setVenueId] = useState(String(initial?.venue_id ?? venues[0]?.venue_id ?? ''))
    const [title, setTitle] = useState(initial?.title ?? '')
    const [date, setDate] = useState(initial ? toLocalInput(initial.date) : '')
    const [price, setPrice] = useState(initial?.ticket_price ?? '0')
    const [artistIds, setArtistIds] = useState<number[]>(
        initial?.artists.map((a) => a.artist_id) ?? []
    )
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function onSubmit(e: FormEvent) {
        e.preventDefault()
        setError(null)
        setBusy(true)
        try {
            const isoDate = new Date(date).toISOString()
            if (id) {
                await api(`/concerts/${id}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                        title,
                        date: isoDate,
                        ticket_price: price,
                        artist_ids: artistIds,
                    }),
                })
                navigate(`/concerts/${id}`)
            } else {
                const created = await api<{ concert_id: number }>('/concerts', {
                    method: 'POST',
                    body: JSON.stringify({
                        venue_id: Number(venueId),
                        title,
                        date: isoDate,
                        ticket_price: price,
                        artist_ids: artistIds,
                    }),
                })
                navigate(`/concerts/${created.concert_id}`)
            }
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    function toggleArtist(artistId: number) {
        setArtistIds((prev) =>
            prev.includes(artistId) ? prev.filter((a) => a !== artistId) : [...prev, artistId]
        )
    }

    return (
        <div className="form-page">
            <span className="eyebrow">Concert</span>
            <h1>{id ? 'Edit concert' : 'New concert'}</h1>
            <form onSubmit={onSubmit}>
                {!id && (
                    <p>
                        <label>
                            Venue{' '}
                            <select value={venueId} onChange={(e) => setVenueId(e.target.value)}>
                                {venues.map((v) => (
                                    <option key={v.venue_id} value={v.venue_id}>
                                        {v.name}, {v.city}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </p>
                )}
                <p>
                    <input
                        placeholder="Title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={150}
                        required
                    />
                </p>
                <p>
                    <label>
                        Date and time{' '}
                        <input
                            type="datetime-local"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            required
                        />
                    </label>
                </p>
                <p>
                    <label>
                        Ticket price ($){' '}
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                        />
                    </label>
                </p>
                <fieldset className="checklist">
                    <legend>Artists</legend>
                    {artists.length === 0 ? (
                        <p className="chat-muted">
                            No artists yet. <Link to="/artists/new">Create an artist profile</Link>
                        </p>
                    ) : (
                        <ul>
                            {artists.map((a) => (
                                <li key={a.artist_id}>
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={artistIds.includes(a.artist_id)}
                                            onChange={() => toggleArtist(a.artist_id)}
                                        />
                                        {a.name}
                                    </label>
                                </li>
                            ))}
                        </ul>
                    )}
                </fieldset>
                {error && <p className="error">{error}</p>}
                <button type="submit" disabled={busy}>
                    {busy ? 'Saving...' : id ? 'Save changes' : 'Create concert'}
                </button>
            </form>
        </div>
    )
}