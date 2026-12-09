// Formatting helpers shared by pages (dates, prices, initials, artwork)

export function initials(name: string) {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

// "Fri · 8:00 PM"
export function dayTime(date: string) {
  const d = new Date(date)
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} · ${d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`
}

// "Tonight", "Tomorrow" or "Sat, Oct 18", followed by the time
export function friendlyWhen(date: string) {
  const d = new Date(date)
  const today = new Date()
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(d) - startOf(today)) / 86_400_000)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (days === 0) return `Tonight · ${time}`
  if (days === 1) return `Tomorrow · ${time}`
  return `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${time}`
}

// "38 min ago", "3 h ago", "2 d ago", then a date
export function timeAgo(date: string) {
  const mins = Math.round((Date.now() - new Date(date).getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} d ago`
  return new Date(date).toLocaleDateString()
}

export function price(value: string | number) {
  const n = Number(value)
  return n === 0 ? 'Free' : `$${n % 1 === 0 ? n : n.toFixed(2)}`
}

// Rotates the stage-light artwork so neighbouring cards look different
const STAGE_VARIANTS = ['', 'alt', 'orange-tint', 'lime-tint'] as const
export function stageClass(id: number) {
  return `stage ${STAGE_VARIANTS[id % STAGE_VARIANTS.length]}`.trim()
}

// Music platforms and sites an artist can link to (must match the API's list)
export const LINK_PLATFORMS = [
  { id: 'spotify', label: 'Spotify' },
  { id: 'apple_music', label: 'Apple Music' },
  { id: 'bandcamp', label: 'Bandcamp' },
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'website', label: 'Website' },
] as const

export function platformLabel(id: string) {
  return LINK_PLATFORMS.find((p) => p.id === id)?.label ?? 'Link'
}

// Suggestions for the genre box; artists can type anything
export const GENRE_SUGGESTIONS = [
  'Indie rock',
  'Dream pop',
  'Hip-hop',
  'R&B',
  'Jazz',
  'Folk',
  'Singer-songwriter',
  'Electronic',
  'House',
  'Techno',
  'Punk',
  'Metal',
  'Country',
  'Soul',
  'Pop',
  'Latin',
  'Blues',
  'Classical',
]
