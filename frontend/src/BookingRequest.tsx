import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'

export type BookingStatus = 'pending' | 'accepted' | 'declined' | 'cancelled'
export type BookingSide = 'artist' | 'venue'

export type Booking = {
  booking_id: number
  status: BookingStatus
  initiated_by: BookingSide
  proposed_date: string | null
  pay_terms: string | null
  message: string | null
  created_at: string
  updated_at: string
  concert_id: number | null
  concert_title: string | null
  venue_id: number
  venue_name: string
  venue_city: string
  venue_owner_id: number
  artist_id: number
  artist_name: string
  artist_user_id: number
  my_side: BookingSide
  other_user_id: number
  can_respond: boolean
  can_cancel: boolean
  can_create_concert: boolean
}

// The request form. An artist passes one venue; a venue owner passes the
// artist plus the venues they own to choose from.
export function BookingRequestForm({
  venues,
  artistId,
  submitLabel,
}: {
  venues: { venue_id: number; name: string }[]
  artistId?: number
  submitLabel: string
}) {
  const [venueId, setVenueId] = useState(String(venues[0]?.venue_id ?? ''))
  const [date, setDate] = useState('')
  const [payTerms, setPayTerms] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<Booking | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setSent(
        await api<Booking>('/bookings', {
          method: 'POST',
          body: JSON.stringify({
            venue_id: Number(venueId),
            artist_id: artistId,
            proposed_date: date ? new Date(date).toISOString() : null,
            pay_terms: payTerms,
            message,
          }),
        })
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <p>
        Request sent. Track it in <Link to="/bookings">your bookings</Link>.
      </p>
    )
  }

  return (
    <form className="booking-form" onSubmit={onSubmit}>
      {venues.length > 1 && (
        <label>
          Venue
          <select value={venueId} onChange={(e) => setVenueId(e.target.value)}>
            {venues.map((v) => (
              <option key={v.venue_id} value={v.venue_id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Proposed date (optional)
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        Pay terms (optional)
        <input
          value={payTerms}
          onChange={(e) => setPayTerms(e.target.value)}
          placeholder="e.g. $200 flat, or 60% of the door"
          maxLength={100}
        />
      </label>
      <label>
        Message
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Introduce yourself and what you have in mind"
          rows={3}
          maxLength={1000}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" className="button primary" disabled={busy || !venueId}>
        {busy ? 'Sending...' : submitLabel}
      </button>
    </form>
  )
}
