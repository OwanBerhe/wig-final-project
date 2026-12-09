import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import PlaceLookup from '../PlaceLookup'

type Venue = {
    venue_id: number
    owner_id: number
    name: string
    address: string
    city: string
    open_to_talent: boolean
    latitude: string | null
    longitude: string | null
}

export default function VenueForm() {
    const { id } = useParams()
    const { token, user } = useAuth()
    const existing = useApi<Venue>(id ? `/venues/${id}` : '/venues')

    if (!token) {
        return (
            <p>
                Please <Link to="/login">log in</Link> to continue.
            </p>
        )
    }
    if (id && existing.loading) return <p>Loading...</p>
    if (id && existing.error) return <p className="error">Error: {existing.error}</p>
    if (id && existing.data && existing.data.owner_id !== user?.user_id) {
        return <p className="error">You do not own this venue.</p>
    }

    return <Fields key={id ?? 'new'} id={id} initial={id ? existing.data : undefined} />
}

function Fields({ id, initial }: { id?: string; initial?: Venue }) {
    const navigate = useNavigate()
    const [name, setName] = useState(initial?.name ?? '')
    const [address, setAddress] = useState(initial?.address ?? '')
    const [city, setCity] = useState(initial?.city ?? '')
    const [openToTalent, setOpenToTalent] = useState(initial?.open_to_talent ?? false)
    const [latitude, setLatitude] = useState(initial?.latitude ?? '')
    const [longitude, setLongitude] = useState(initial?.longitude ?? '')
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function onSubmit(e: FormEvent) {
        e.preventDefault()
        setError(null)
        setBusy(true)
        try {
            const body = JSON.stringify({
                name,
                address,
                city,
                open_to_talent: openToTalent,
                latitude: latitude === '' ? null : latitude,
                longitude: longitude === '' ? null : longitude,
            })
            if (id) {
                await api(`/venues/${id}`, { method: 'PUT', body })
                navigate(`/venues/${id}`)
            } else {
                const created = await api<{ venue_id: number }>('/venues', { method: 'POST', body })
                navigate(`/venues/${created.venue_id}`)
            }
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    return (
        <div className="form-page">
            <span className="eyebrow">Venue</span>
            <h1>{id ? 'Edit venue' : 'New venue'}</h1>
            <form onSubmit={onSubmit}>
                <p>
                    <input
                        placeholder="Venue name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={100}
                        required
                    />
                </p>
                <p>
                    <input
                        placeholder="Address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        maxLength={255}
                        required
                    />
                </p>
                <p>
                    <input
                        placeholder="City"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        maxLength={100}
                        required
                    />
                </p>
                <PlaceLookup
                    query={city}
                    buttonLabel="Look up coordinates from city"
                    onSelect={(place) => {
                        setLatitude(place.latitude.toFixed(6))
                        setLongitude(place.longitude.toFixed(6))
                    }}
                />
                <p className="row-2">
                    <input
                        type="number"
                        step="any"
                        min="-90"
                        max="90"
                        placeholder="Latitude"
                        value={latitude}
                        onChange={(e) => setLatitude(e.target.value)}
                    />{' '}
                    <input
                        type="number"
                        step="any"
                        min="-180"
                        max="180"
                        placeholder="Longitude"
                        value={longitude}
                        onChange={(e) => setLongitude(e.target.value)}
                    />
                </p>
                <p>
                    <label>
                        <input
                            type="checkbox"
                            checked={openToTalent}
                            onChange={(e) => setOpenToTalent(e.target.checked)}
                        />{' '}
                        Open to talent
                    </label>
                </p>
                {error && <p className="error">{error}</p>}
                <button type="submit" disabled={busy}>
                    {busy ? 'Saving...' : id ? 'Save changes' : 'Create venue'}
                </button>
            </form>
        </div>
    )
}