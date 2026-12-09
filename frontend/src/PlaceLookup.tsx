import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { api } from './api'

export type Place = {
    name: string
    region: string | null
    country: string | null
    latitude: number
    longitude: number
    label: string
}

type Props = {
    onSelect: (place: Place) => void
    query?: string
    buttonLabel?: string
    placeholder?: string
}

export default function PlaceLookup({
    onSelect,
    query,
    buttonLabel = 'Find place',
    placeholder = 'City name',
}: Props) {
    const [typed, setTyped] = useState('')
    const [places, setPlaces] = useState<Place[] | null>(null)
    const [chosen, setChosen] = useState<string | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const text = (query ?? typed).trim()

    function choose(place: Place) {
        setChosen(place.label)
        setPlaces(null)
        onSelect(place)
    }

    async function lookup() {
        if (text.length < 2) {
            setError('Enter at least 2 characters')
            return
        }
        setLoading(true)
        setError(null)
        setChosen(null)
        setPlaces(null)
        try {
            const found = await api<Place[]>(`/geocode?q=${encodeURIComponent(text)}`)
            if (found.length === 1) {
                choose(found[0])
            } else {
                setPlaces(found)
            }
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setLoading(false)
        }
    }

    function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
        if (e.key === 'Enter') {
            e.preventDefault()
            lookup()
        }
    }

    return (
        <div className="place-lookup">
            {query === undefined && (
                <input
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder={placeholder}
                    maxLength={100}
                />
            )}{' '}
            <button type="button" onClick={lookup} disabled={loading}>
                {loading ? 'Looking up...' : buttonLabel}
            </button>
            {error && <p className="error">{error}</p>}
            {chosen && <p className="muted">Using: {chosen}</p>}
            {places?.length === 0 && <p>No matching place found.</p>}
            {places && places.length > 1 && (
                <div>
                    <p className="muted">Choose a match:</p>
                    <div className="place-matches">
                        {places.map((p) => (
                            <button type="button" className="chip" key={`${p.latitude},${p.longitude}`} onClick={() => choose(p)}>
                                {p.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}