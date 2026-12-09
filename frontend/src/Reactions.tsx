import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { useAuth } from './AuthContext'

export type ReactionType = 'like' | 'dislike'
export type ReactionSummary = { likes: number; dislikes: number; my_reaction: ReactionType | null }

// Like / dislike buttons for a post. Clicking your current reaction again removes it.
export function Reactions({ postId, initial }: { postId: number; initial: ReactionSummary }) {
  const { token } = useAuth()
  const [summary, setSummary] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function react(type: ReactionType) {
    setBusy(true)
    setError(null)
    try {
      const removing = summary.my_reaction === type
      setSummary(
        await api<ReactionSummary>(`/posts/${postId}/reaction`, {
          method: removing ? 'DELETE' : 'PUT',
          body: removing ? undefined : JSON.stringify({ type }),
        })
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const buttons: { type: ReactionType; label: string; icon: string; count: number }[] = [
    { type: 'like', label: 'Like', icon: '👍', count: summary.likes },
    { type: 'dislike', label: 'Dislike', icon: '👎', count: summary.dislikes },
  ]

  return (
    <div className="reactions">
      {buttons.map((b) =>
        token ? (
          <button
            key={b.type}
            type="button"
            className={`chip${summary.my_reaction === b.type ? ' on' : ''}`}
            aria-pressed={summary.my_reaction === b.type}
            aria-label={`${b.label} (${b.count})`}
            onClick={() => react(b.type)}
            disabled={busy}
          >
            {b.icon} {b.count}
          </button>
        ) : (
          <Link key={b.type} to="/login" className="chip" aria-label={`Log in to ${b.label.toLowerCase()}`}>
            {b.icon} {b.count}
          </Link>
        )
      )}
      {error && <span className="error">{error}</span>}
    </div>
  )
}
