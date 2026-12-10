import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { Avatar, EventRow, Icon } from '../ui'
import { Reactions } from '../Reactions'
import { FollowButton } from '../FollowButton'
import type { ReactionSummary } from '../Reactions'
import { friendlyWhen, stageClass, timeAgo } from '../format'

type Concert = {
    concert_id: number
    title: string
    date: string
    ticket_price: string
    venue_id: number
    venue_name: string
    venue_city: string
}

type ConcertDetail = { artists: { artist_id: number; name: string; avatar_url: string | null }[] }

type Social = { tickets_sold: number; has_ticket: boolean }

type FeedPost = ReactionSummary & {
    post_id: number
    body: string
    image_url: string | null
    created_at: string
    author_username: string
    author_avatar_url: string | null
    concert_id: number
    concert_title: string
    venue_id: number
    venue_name: string
    comment_count: number
    latest_comment: { comment_id: number; username: string; body: string } | null
    rating_average: number | null
    rating_count: number
}

type Artist = { artist_id: number; user_id: number; name: string; bio: string | null; avatar_url: string | null }
type Venue = { venue_id: number; owner_id: number; name: string; city: string }

const DAY = 86_400_000

const FILTERS = [
    { id: 'all', label: 'For you' },
    { id: 'tonight', label: 'Tonight' },
    { id: 'week', label: 'This week' },
    { id: 'under20', label: 'Under $20' },
    { id: 'free', label: 'Free' },
] as const
type FilterId = (typeof FILTERS)[number]['id']

function matches(filter: FilterId, c: Concert, now: number) {
    const t = new Date(c.date).getTime()
    const price = Number(c.ticket_price)
    switch (filter) {
        case 'tonight':
            return new Date(c.date).toDateString() === new Date(now).toDateString()
        case 'week':
            return t - now < 7 * DAY
        case 'under20':
            return price < 20
        case 'free':
            return price === 0
        default:
            return true
    }
}

type Following = { venues: { venue_id: number }[]; artists: { artist_id: number }[] }

export default function Home() {
    const { token, user } = useAuth()
    // Bumped after a follow/unfollow so the feed reloads
    const [version, setVersion] = useState(0)
    // Signed in: the discovery page only shows venues and artists you follow
    const following = useApi<Following>(token ? `/users/me/following?v=${version}` : null)
    const onlyFollowed = token ? `following=1&v=${version}` : ''
    const concerts = useApi<Concert[]>(`/concerts?${onlyFollowed}`)
    const posts = useApi<FeedPost[]>(`/posts?limit=10&${onlyFollowed}`)
    const artists = useApi<Artist[]>('/artists')
    const venues = useApi<Venue[]>('/venues')
    const [filter, setFilter] = useState<FilterId>('all')
    const followsNothing =
        !!following.data && following.data.venues.length === 0 && following.data.artists.length === 0
    const followedVenues = new Set(following.data?.venues.map((v) => v.venue_id))
    const followedArtists = new Set(following.data?.artists.map((a) => a.artist_id))
    // Suggestions: not your own venue or artist page, ones you don't follow first
    const suggestedArtists = (artists.data ?? [])
        .filter((a) => a.user_id !== user?.user_id)
        .sort((a, b) => Number(followedArtists.has(a.artist_id)) - Number(followedArtists.has(b.artist_id)))
    const suggestedVenues = (venues.data ?? [])
        .filter((v) => v.owner_id !== user?.user_id)
        .sort((a, b) => Number(followedVenues.has(a.venue_id)) - Number(followedVenues.has(b.venue_id)))
    const refresh = () => setVersion((n) => n + 1)
    // Read the clock once, when the page opens
    const [now] = useState(() => Date.now())

    // /concerts is sorted by date, so the first future ones are the soonest
    const upcoming = (concerts.data ?? []).filter((c) => new Date(c.date).getTime() >= now)
    const shown = upcoming.filter((c) => matches(filter, c, now))
    const [featured, ...rest] = shown

    const nowDate = new Date(now)
    const stamp = `${nowDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · ${nowDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`

    return (
        <div>
            <section className="home-hero">
                <div>
                    <span className="eyebrow">{stamp}</span>
                    <h1>
                        Find your next
                        <br />
                        favorite night.
                    </h1>
                </div>
                <p className="tagline">Live music, honest takes, and people who get it. See what's happening around you.</p>
            </section>

            <div className="chips" role="group" aria-label="Filter concerts">
                {FILTERS.map((f) => (
                    <button
                        key={f.id}
                        type="button"
                        className={`chip${filter === f.id ? ' on' : ''}`}
                        aria-pressed={filter === f.id}
                        onClick={() => setFilter(f.id)}
                    >
                        {f.label}
                    </button>
                ))}
                <Link to="/search" className="chip">
                    Nearby
                </Link>
            </div>

            <div className="home-grid">
                <div>
                    {followsNothing && (
                        <div className="card">
                            <span className="eyebrow">Make it yours</span>
                            <h2>Follow venues and artists</h2>
                            <p className="muted">
                                Your discovery page shows shows and posts from the venues and artists you follow. Pick a
                                few from “Worth checking out”, or browse <Link to="/venues">venues</Link> and{' '}
                                <Link to="/artists">artists</Link>.
                            </p>
                        </div>
                    )}
                    {concerts.loading && <div className="card">Loading shows...</div>}
                    {concerts.error && <p className="error">Error: {concerts.error}</p>}
                    {concerts.data && !featured && !followsNothing && (
                        <div className="empty">
                            No upcoming shows{token ? ' from who you follow' : ''}
                            {filter === 'all' ? ' yet' : ' match this filter'}.{' '}
                            <Link to="/concerts">See all concerts</Link>
                        </div>
                    )}
                    {featured && <Featured key={featured.concert_id} concert={featured} now={now} />}

                    <div className="section-rule">
                        <span className="eyebrow">{token ? 'From who you follow' : 'From your scene'}</span>
                    </div>
                    {posts.loading && <p className="muted">Loading posts...</p>}
                    {posts.error && <p className="error">Error: {posts.error}</p>}
                    {posts.data?.length === 0 && !followsNothing && (
                        <div className="empty">No posts yet. Open a concert and tell people if it was good.</div>
                    )}
                    {posts.data?.map((p) => <FeedCard key={p.post_id} post={p} />)}
                </div>

                <aside className="home-side">
                    <div className="card">
                        <span className="eyebrow">On your radar</span>
                        <div className="side-head">
                            <h2>Coming up</h2>
                            <Link to="/concerts">View all</Link>
                        </div>
                        {rest.length === 0 ? (
                            <p className="muted">Nothing else scheduled yet.</p>
                        ) : (
                            <ul className="event-list">
                                {rest.slice(0, 4).map((c, i) => (
                                    <li key={c.concert_id}>
                                        <EventRow concert={c} index={i} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="card scene-card">
                        <div className="stage alt" />
                        <div className="scene-body">
                            <span className="eyebrow">Your local scene</span>
                            <h2>Shows near you</h2>
                            <p className="muted">Search by city or distance and see what's on this week.</p>
                            <Link to="/search" className="button">
                                <Icon name="compass" /> Explore nearby
                            </Link>
                        </div>
                    </div>

                    <div className="card">
                        <div className="side-head">
                            <h2>Worth checking out</h2>
                        </div>
                        <ul className="people">
                            {suggestedArtists.slice(0, 3).map((a) => (
                                <li key={`a${a.artist_id}`}>
                                    <Avatar name={a.name} src={a.avatar_url} />
                                    <span className="who">
                                        <Link to={`/artists/${a.artist_id}`}>{a.name}</Link>
                                        <span>Artist</span>
                                    </span>
                                    {token && following.data ? (
                                        <FollowButton
                                            kind="artist"
                                            id={a.artist_id}
                                            compact
                                            initial={{ follower_count: 0, is_following: followedArtists.has(a.artist_id) }}
                                            onChange={refresh}
                                        />
                                    ) : (
                                        <Link to={`/artists/${a.artist_id}`} className="round-link" aria-label={`Open ${a.name}`}>
                                            <Icon name="chevron" size={16} />
                                        </Link>
                                    )}
                                </li>
                            ))}
                            {suggestedVenues.slice(0, 3).map((v) => (
                                <li key={`v${v.venue_id}`}>
                                    <Avatar name={v.name} />
                                    <span className="who">
                                        <Link to={`/venues/${v.venue_id}`}>{v.name}</Link>
                                        <span>Venue · {v.city}</span>
                                    </span>
                                    {token && following.data ? (
                                        <FollowButton
                                            kind="venue"
                                            id={v.venue_id}
                                            compact
                                            initial={{ follower_count: 0, is_following: followedVenues.has(v.venue_id) }}
                                            onChange={refresh}
                                        />
                                    ) : (
                                        <Link to={`/venues/${v.venue_id}`} className="round-link" aria-label={`Open ${v.name}`}>
                                            <Icon name="chevron" size={16} />
                                        </Link>
                                    )}
                                </li>
                            ))}
                            {suggestedArtists.length === 0 && suggestedVenues.length === 0 && (
                                <li className="muted">No artists or venues yet.</li>
                            )}
                        </ul>
                    </div>
                </aside>
            </div>
        </div>
    )
}

// ---------- Featured concert ----------

function Featured({ concert, now }: { concert: Concert; now: number }) {
    const { token } = useAuth()
    const detail = useApi<ConcertDetail>(`/concerts/${concert.concert_id}`)
    const social = useApi<Social>(`/concerts/${concert.concert_id}/social`)
    const [updated, setUpdated] = useState<Social | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const current = updated ?? social.data

    const when = new Date(concert.date)
    const isToday = when.toDateString() === new Date(now).toDateString()
    const badge = isToday ? 'Happening tonight' : when.getTime() - now < 7 * DAY ? 'This week' : 'Up next'
    const lineup = detail.data?.artists ?? []

    async function getTicket() {
        setBusy(true)
        setError(null)
        try {
            setUpdated(await api<Social>(`/concerts/${concert.concert_id}/ticket`, { method: 'POST' }))
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <article className="feature">
            <div className={`feature-art ${stageClass(concert.concert_id)}`}>
                <span className="badge">{badge}</span>
                <span className="eyebrow lime">{concert.venue_name} presents</span>
                <h2 className="feature-title">
                    <Link to={`/concerts/${concert.concert_id}`}>{concert.title}</Link>
                </h2>
                <div className="meta-row">
                    <span>
                        <Icon name="calendar" size={16} /> {friendlyWhen(concert.date)}
                    </span>
                    <span>
                        <Icon name="pin" size={16} /> {concert.venue_name}, {concert.venue_city}
                    </span>
                    {lineup.length > 0 && (
                        <span>
                            <Icon name="music" size={16} /> {lineup.map((a) => a.name).join(', ')}
                        </span>
                    )}
                </div>
            </div>
            <div className="feature-foot">
                <span className="going">
                    {lineup.length > 0 && (
                        <span className="avatar-stack">
                            {lineup.slice(0, 3).map((a) => (
                                <Avatar key={a.artist_id} name={a.name} size="sm" src={a.avatar_url} />
                            ))}
                        </span>
                    )}
                    <span>
                        <strong>{current?.tickets_sold ?? '–'}</strong>{' '}
                        {current?.tickets_sold === 1 ? 'person is' : 'people are'} going
                    </span>
                </span>
                <div className="actions">
                    <Link to={`/concerts/${concert.concert_id}`} className="button">
                        Details
                    </Link>
                    {!token ? (
                        <Link to="/login" className="button primary">
                            I'm in <Icon name="plus" size={16} />
                        </Link>
                    ) : current?.has_ticket ? (
                        <Link to={`/concerts/${concert.concert_id}`} className="button primary">
                            You're in ✓
                        </Link>
                    ) : (
                        <button type="button" className="button primary" onClick={getTicket} disabled={busy || !current}>
                            I'm in <Icon name="plus" size={16} />
                        </button>
                    )}
                </div>
                {error && <p className="error">{error}</p>}
            </div>
        </article>
    )
}

// ---------- Feed post ----------

function FeedCard({ post }: { post: FeedPost }) {
    return (
        <article className="card post">
            <div className="post-head">
                <Avatar name={post.author_username} src={post.author_avatar_url} />
                <span className="who">
                    <strong>{post.author_username}</strong>
                    <span>
                        at <Link to={`/venues/${post.venue_id}`}>{post.venue_name}</Link> · {timeAgo(post.created_at)}
                    </span>
                </span>
            </div>
            {post.image_url && (
                <img
                    className="post-image"
                    src={post.image_url}
                    alt={post.body || `Photo by ${post.author_username}`}
                    loading="lazy"
                />
            )}
            {post.body && <p className="post-body">{post.body}</p>}
            <div className={`post-art ${stageClass(post.concert_id)}`}>
                <Link to={`/concerts/${post.concert_id}`} className="tag">
                    <Icon name="music" size={14} /> {post.concert_title}
                </Link>
            </div>
            <Reactions postId={post.post_id} initial={post} />
            <div className="post-stats">
                <Link to={`/concerts/${post.concert_id}`} className="muted">
                    <span>
                        <Icon name="message" /> {post.comment_count}
                    </span>
                </Link>
                {post.rating_average !== null && (
                    <span>
                        <Icon name="star" className="star-icon" size={16} />
                        <strong>{post.rating_average}</strong> · {post.rating_count}{' '}
                        {post.rating_count === 1 ? 'rating' : 'ratings'}
                    </span>
                )}
            </div>
            {post.latest_comment && (
                <div className="post-latest">
                    <Avatar name={post.latest_comment.username} size="sm" />
                    <span>
                        <strong>{post.latest_comment.username}</strong> {post.latest_comment.body}
                    </span>
                </div>
            )}
        </article>
    )
}
