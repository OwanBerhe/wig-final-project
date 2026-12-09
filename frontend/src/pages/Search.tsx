import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import PlaceLookup from '../PlaceLookup'
import { EventRow, Icon } from '../ui'
import { price } from '../format'

type Result = {
    concert_id: number
    title: string
    date: string
    ticket_price: string
    venue_name: string
    venue_city: string
    distance_mi: number | null
}

export default function Search() {
    const [q, setQ] = useState('')
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')
    const [maxPrice, setMaxPrice] = useState('')
    const [lat, setLat] = useState('')
    const [lng, setLng] = useState('')
    const [radius, setRadius] = useState('25')
    const [sort, setSort] = useState('')
    const [results, setResults] = useState<Result[] | null>(null)
    const [loading, setLoading] = useState(false)
    const [locating, setLocating] = useState(false)
    const [error, setError] = useState<string | null>(null)

    function useMyLocation() {
        if (!navigator.geolocation) {
            setError('Location is not supported by this browser')
            return
        }
        setLocating(true)
        setError(null)
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLat(pos.coords.latitude.toFixed(6))
                setLng(pos.coords.longitude.toFixed(6))
                setLocating(false)
            },
            () => {
                setError('Could not get your location')
                setLocating(false)
            }
        )
    }

    function onSubmit(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        if (q.trim()) params.set('q', q.trim())
        if (from) params.set('from', from)
        if (to) params.set('to', to)
        if (maxPrice) params.set('max_price', maxPrice)
        if (lat && lng) {
            params.set('lat', lat)
            params.set('lng', lng)
            params.set('radius_mi', radius || '25')
        }
        if (sort) params.set('sort', sort)

        api<Result[]>(`/search?${params.toString()}`)
            .then(setResults)
            .catch((err: Error) => {
                setResults(null)
                setError(err.message)
            })
            .finally(() => setLoading(false))
    }

    function onReset() {
        setQ('')
        setFrom('')
        setTo('')
        setMaxPrice('')
        setLat('')
        setLng('')
        setRadius('25')
        setSort('')
        setResults(null)
        setError(null)
    }

    return (
        <div>
            <div className="page-head">
                <div>
                    <span className="eyebrow">Explore</span>
                    <h1>Find a show</h1>
                    <p>Search concerts, venues and artists. Narrow it down by date, price or distance.</p>
                </div>
            </div>

            <form className="search-form" onSubmit={onSubmit}>
                <div className="search-main">
                    <input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Concert, venue or artist"
                        maxLength={200}
                        aria-label="Search"
                    />
                    <button type="submit" disabled={loading}>
                        <Icon name="search" /> Search
                    </button>
                </div>

                <div className="search-grid">
                    <label>
                        From
                        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                    </label>
                    <label>
                        To
                        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                    </label>
                    <label>
                        Max price ($)
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={maxPrice}
                            onChange={(e) => setMaxPrice(e.target.value)}
                        />
                    </label>
                    <label>
                        Sort by
                        <select value={sort} onChange={(e) => setSort(e.target.value)}>
                            <option value="">Default</option>
                            <option value="relevance">Relevance</option>
                            <option value="date">Date</option>
                            <option value="distance">Distance</option>
                        </select>
                    </label>
                </div>

                <span className="eyebrow">Near a place</span>
                <PlaceLookup
                    buttonLabel="Find city"
                    onSelect={(place) => {
                        setLat(place.latitude.toFixed(6))
                        setLng(place.longitude.toFixed(6))
                    }}
                />
                <div className="search-row">
                    <input
                        type="number"
                        step="any"
                        min="-90"
                        max="90"
                        placeholder="Latitude"
                        value={lat}
                        onChange={(e) => setLat(e.target.value)}
                        aria-label="Latitude"
                    />
                    <input
                        type="number"
                        step="any"
                        min="-180"
                        max="180"
                        placeholder="Longitude"
                        value={lng}
                        onChange={(e) => setLng(e.target.value)}
                        aria-label="Longitude"
                    />
                    <input
                        type="number"
                        min="1"
                        max="500"
                        value={radius}
                        onChange={(e) => setRadius(e.target.value)}
                        aria-label="Radius in miles"
                        title="Radius in miles"
                    />
                    <span className="muted">miles</span>
                    <button type="button" onClick={useMyLocation} disabled={locating}>
                        <Icon name="pin" /> {locating ? 'Locating...' : 'Use my location'}
                    </button>
                </div>
                <div className="actions flush">
                    <button type="button" onClick={onReset}>
                        Reset
                    </button>
                </div>
            </form>

            {loading && <p className="muted">Searching...</p>}
            {error && <p className="error">Error: {error}</p>}
            {!loading && results?.length === 0 && <div className="empty">No shows match that search.</div>}
            {!loading && results && results.length > 0 && (
                <ul className="event-list boxed">
                    {results.map((r, i) => (
                        <li key={r.concert_id}>
                            <EventRow
                                concert={r}
                                index={i}
                                side={
                                    r.distance_mi !== null
                                        ? `${r.distance_mi.toFixed(1)} mi · ${price(r.ticket_price)}`
                                        : price(r.ticket_price)
                                }
                            />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
