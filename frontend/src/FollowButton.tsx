import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { useAuth } from './AuthContext'

export type FollowSummary = { follower_count: number; is_following: boolean }

// Follow / unfollow a venue or an artist. What you follow fills your
// discovery (home) page.
export function FollowButton({
  kind,
  id,
  initial,
  compact = false,
  onChange,
}: {
  kind: 'venue' | 'artist'
  id: number
  initial: FollowSummary
  // Compact: a small button with no follower count (for lists)
  compact?: boolean
  onChange?: (summary: FollowSummary) => void
}) {
  const { token } = useAuth()
  const [summary, setSummary] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const followers = `${summary.follower_count} ${summary.follower_count === 1 ? 'follower' : 'followers'}`

  if (!token) {
    return (
      <span className="follow">
        <Link to="/login" className={compact ? 'chip' : 'button'}>
          Follow
        </Link>
        {!compact && <span className="muted">{followers}</span>}
      </span>
    )
  }

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      const next = await api<FollowSummary>(`/${kind}s/${id}/follow`, {
        method: summary.is_following ? 'DELETE' : 'PUT',
      })
      setSummary(next)
      onChange?.(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="follow">
      <button
        type="button"
        className={compact ? `chip${summary.is_following ? ' on' : ''}` : summary.is_following ? 'button' : 'button primary'}
        aria-pressed={summary.is_following}
        onClick={toggle}
        disabled={busy}
      >
        {summary.is_following ? 'Following ✓' : 'Follow'}
      </button>
      {!compact && <span className="muted">{followers}</span>}
      {error && <span className="error">{error}</span>}
    </span>
  )
}
