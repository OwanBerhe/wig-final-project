import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'
import { Avatar, Icon } from '../ui'

type Artist = {
    artist_id: number
    name: string
    bio: string | null
    avatar_url: string | null
}

export default function Artists() {
    const { user } = useAuth()
    const { data, loading, error } = useApi<Artist[]>('/artists')

    return (
        <div>
            <div className="page-head">
                <div>
                    <span className="eyebrow">Community</span>
                    <h1>Artists</h1>
                    <p>The people on stage.</p>
                </div>
                {user?.role === 'artist' && (
                    <div className="actions">
                        <Link to="/artists/new" className="button primary">
                            <Icon name="plus" /> New artist profile
                        </Link>
                    </div>
                )}
            </div>
            {loading && <p className="muted">Loading...</p>}
            {error && <p className="error">Error: {error}</p>}
            {data && data.length === 0 && <div className="empty">No artists yet.</div>}
            <div className="tile-grid">
                {data?.map((a) => (
                    <Link className="card tile" to={`/artists/${a.artist_id}`} key={a.artist_id}>
                        <Avatar name={a.name} size="lg" src={a.avatar_url} />
                        <h2>{a.name}</h2>
                        <p>{a.bio || 'No bio yet.'}</p>
                    </Link>
                ))}
            </div>
        </div>
    )
}
