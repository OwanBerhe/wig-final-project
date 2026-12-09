import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { platformLabel } from '../format'
import { Avatar, EventRow, Icon, ProfileBanner } from '../ui'
import { BookingRequestForm } from '../BookingRequest'
import { FollowButton } from '../FollowButton'
import type { FollowSummary } from '../FollowButton'

type Concert = {
    concert_id: number
    title: string
    date: string
    ticket_price: string
    venue_id: number
    venue_name: string
    venue_city: string
}

type Artist = {
    artist_id: number
    user_id: number
    name: string
    bio: string | null
    genre: string | null
    act_type: 'solo' | 'band' | null
    username: string
    location: string | null
    avatar_url: string | null
    banner_url: string | null
    links: { link_id: number; platform: string; url: string }[]
    tracks: { track_id: number; title: string; url: string }[]
    concerts: Concert[]
    venues_played: { venue_id: number; name: string; city: string; shows: number; last_played: string }[]
} & FollowSummary

export default function ArtistDetail() {
    const { id } = useParams()
    const { user } = useAuth()
    const navigate = useNavigate()
    const { data: artist, loading, error } = useApi<Artist>(`/artists/${id}`)
    const [deleting, setDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState<string | null>(null)
    const [now] = useState(() => Date.now())

    async function onDelete() {
        if (!window.confirm('Delete this artist profile and its audio clips?')) return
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
    const upcoming = artist.concerts.filter((c) => new Date(c.date).getTime() > now)
    const past = artist.concerts.filter((c) => new Date(c.date).getTime() <= now).reverse()
    const tags = [artist.act_type === 'band' ? 'Band' : artist.act_type === 'solo' ? 'Solo act' : null, artist.genre].filter(
        Boolean
    )

    return (
        <div>
            <ProfileBanner src={artist.banner_url} seed={artist.artist_id} />
            <div className="profile-top">
                <Avatar name={artist.name} size="xl" src={artist.avatar_url} />
                <div className="profile-id">
                    <span className="eyebrow lime">Artist</span>
                    <h1>{artist.name}</h1>
                    {tags.length > 0 && (
                        <div className="chips">
                            {tags.map((t) => (
                                <span key={t} className="chip">
                                    {t}
                                </span>
                            ))}
                        </div>
                    )}
                    {artist.location && (
                        <p className="muted">
                            <Icon name="pin" size={14} /> {artist.location}
                        </p>
                    )}
                </div>
                <div className="actions flush">
                    {!isOwner && (
                        <FollowButton
                            key={artist.artist_id}
                            kind="artist"
                            id={artist.artist_id}
                            initial={{ follower_count: artist.follower_count, is_following: artist.is_following }}
                        />
                    )}
                    <Link to={`/users/${artist.user_id}`} className="button">
                        <Icon name="user" /> @{artist.username}
                    </Link>
                    {isOwner && (
                        <>
                            <Link to={`/artists/${artist.artist_id}/edit`} className="button primary">
                                Edit artist page
                            </Link>
                            <button type="button" className="danger" onClick={onDelete} disabled={deleting}>
                                {deleting ? 'Deleting...' : 'Delete'}
                            </button>
                        </>
                    )}
                </div>
            </div>
            {deleteError && <p className="error">{deleteError}</p>}

            <div className="detail-layout">
                <div className="detail-main">
                    <div className="card">
                        <span className="eyebrow">About</span>
                        <p className="pre-wrap">{artist.bio || 'No bio yet.'}</p>
                    </div>

                    {(artist.tracks.length > 0 || isOwner) && (
                        <>
                            <div className="section-rule">
                                <span className="eyebrow">Listen</span>
                            </div>
                            {artist.tracks.length === 0 ? (
                                <div className="empty">
                                    No clips yet. <Link to={`/artists/${artist.artist_id}/edit`}>Upload one</Link> so people can hear you.
                                </div>
                            ) : (
                                <ul className="track-list card">
                                    {artist.tracks.map((t) => (
                                        <li key={t.track_id}>
                                            <Icon name="music" />
                                            <span className="track-title">{t.title}</span>
                                            <audio controls preload="none" src={t.url} />
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}

                    <div className="section-rule">
                        <span className="eyebrow">Upcoming shows</span>
                    </div>
                    {upcoming.length === 0 ? (
                        <div className="empty">No upcoming shows.</div>
                    ) : (
                        <ul className="event-list boxed">
                            {upcoming.map((c, i) => (
                                <li key={c.concert_id}>
                                    <EventRow concert={c} index={i} />
                                </li>
                            ))}
                        </ul>
                    )}

                    {past.length > 0 && (
                        <>
                            <div className="section-rule">
                                <span className="eyebrow">Past shows</span>
                            </div>
                            <ul className="event-list boxed">
                                {past.map((c, i) => (
                                    <li key={c.concert_id}>
                                        <EventRow concert={c} index={i + 1} />
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>

                <aside className="detail-side">
                    {user?.role === 'venue_owner' && !isOwner && (
                        <InviteArtist artistId={artist.artist_id} ownerId={user.user_id} />
                    )}
                    {artist.links.length > 0 && (
                        <div className="card">
                            <span className="eyebrow">Listen &amp; follow</span>
                            <ul className="link-list">
                                {artist.links.map((l) => (
                                    <li key={l.link_id}>
                                        <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">
                                            <Icon name="link" size={16} />
                                            <span>{platformLabel(l.platform)}</span>
                                            <span className="muted">{new URL(l.url).hostname.replace(/^www\./, '')}</span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <div className="card">
                        <span className="eyebrow">Venues played</span>
                        {artist.venues_played.length === 0 ? (
                            <p className="muted">No past shows yet.</p>
                        ) : (
                            <ul className="people">
                                {artist.venues_played.map((v) => (
                                    <li key={v.venue_id}>
                                        <Avatar name={v.name} />
                                        <span className="who">
                                            <Link to={`/venues/${v.venue_id}`}>{v.name}</Link>
                                            <span>
                                                {v.city} · {v.shows} {v.shows === 1 ? 'show' : 'shows'}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    )
}

// Venue owners invite this artist to play at one of their venues
function InviteArtist({ artistId, ownerId }: { artistId: number; ownerId: number }) {
    const venues = useApi<{ venue_id: number; owner_id: number; name: string }[]>('/venues')
    const mine = (venues.data ?? []).filter((v) => v.owner_id === ownerId)

    return (
        <div className="card">
            <span className="eyebrow">Book this artist</span>
            {venues.loading && <p className="muted">Loading...</p>}
            {venues.error && <p className="error">{venues.error}</p>}
            {venues.data && mine.length === 0 && (
                <p className="muted">
                    <Link to="/venues/new">Add a venue</Link> to invite artists to play.
                </p>
            )}
            {mine.length > 0 && (
                <BookingRequestForm venues={mine} artistId={artistId} submitLabel="Invite to play" />
            )}
        </div>
    )
}
