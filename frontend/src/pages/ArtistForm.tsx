import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { useAuth } from '../AuthContext'

type Artist = { artist_id: number; user_id: number; name: string; bio: string | null }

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
    if (id && existing.loading) return <p>Loading...</p>
    if (id && existing.error) return <p className="error">Error: {existing.error}</p>
    if (id && existing.data && existing.data.user_id !== user?.user_id) {
        return <p className="error">You do not own this artist profile.</p>
    }

    return <Fields key={id ?? 'new'} id={id} initial={id ? existing.data : undefined} />
}

function Fields({ id, initial }: { id?: string; initial?: Artist }) {
    const navigate = useNavigate()
    const [name, setName] = useState(initial?.name ?? '')
    const [bio, setBio] = useState(initial?.bio ?? '')
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function onSubmit(e: FormEvent) {
        e.preventDefault()
        setError(null)
        setBusy(true)
        try {
            if (id) {
                await api(`/artists/${id}`, { method: 'PUT', body: JSON.stringify({ name, bio }) })
                navigate(`/artists/${id}`)
            } else {
                const created = await api<{ artist_id: number }>('/artists', {
                    method: 'POST',
                    body: JSON.stringify({ name, bio }),
                })
                navigate(`/artists/${created.artist_id}`)
            }
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    return (
        <div className="form-page">
            <span className="eyebrow">Artist profile</span>
            <h1>{id ? 'Edit artist' : 'New artist profile'}</h1>
            <form onSubmit={onSubmit}>
                <p>
                    <input
                        placeholder="Artist name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={100}
                        required
                    />
                </p>
                <p>
                    <textarea
                        placeholder="Bio"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        rows={5}
                        cols={40}
                    />
                </p>
                {error && <p className="error">{error}</p>}
                <button type="submit" disabled={busy}>
                    {busy ? 'Saving...' : id ? 'Save changes' : 'Create profile'}
                </button>
            </form>
        </div>
    )
}