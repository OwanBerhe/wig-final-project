//Was It Good? look: icons, avatars,
import { Link } from 'react-router-dom'
import { dayTime, initials, stageClass } from './format'

// Icons
const ICONS = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h5v-6h4v6h5V9.5" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />
      <path d="M9 9h6M9 15h6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="1.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  message: <path d="M4 5h16v11H9l-5 4z" />,
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 16v4h16v-4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l10-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  star: (
    <path
      d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"
      fill="currentColor"
      stroke="none"
    />
  ),
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICONS[name]}
    </svg>
  )
}

// Avatars 

const AVATAR_COLOURS = ['violet', 'lime', 'orange'] as const

// The same name always gets the same colour
function colourFor(name: string) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLOURS[hash % AVATAR_COLOURS.length]
}

// Shows the uploaded picture when there is one, otherwise coloured initials
export function Avatar({
  name,
  size,
  src,
}: {
  name: string
  size?: 'sm' | 'lg' | 'xl'
  src?: string | null
}) {
  const cls = `avatar ${colourFor(name)}${size ? ` ${size}` : ''}`
  if (src) return <img className={cls} src={src} alt="" loading="lazy" />
  return (
    <span className={cls} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

// Dates

const BLOCK_COLOURS = ['', 'lime', 'orange'] as const

export function DateBlock({ date, index = 0 }: { date: string; index?: number }) {
  const d = new Date(date)
  return (
    <span className={`date-block ${BLOCK_COLOURS[index % BLOCK_COLOURS.length]}`}>
      <strong>{d.getDate()}</strong>
      <span>{d.toLocaleDateString(undefined, { month: 'short' })}</span>
    </span>
  )
}

// Event rows
export type EventSummary = {
  concert_id: number
  title: string
  date: string
  venue_name?: string
  venue_city?: string
  ticket_price?: string
}

export function EventRow({
  concert,
  index = 0,
  side,
}: {
  concert: EventSummary
  index?: number
  side?: string
}) {
  const where = [concert.venue_name, concert.venue_city].filter(Boolean).join(', ')
  return (
    <Link className="event-row" to={`/concerts/${concert.concert_id}`}>
      <DateBlock date={concert.date} index={index} />
      <span className="event-info">
        <span className="event-title">{concert.title}</span>
        {where && <span className="event-sub">{where}</span>}
        <span className="event-sub">{dayTime(concert.date)}</span>
      </span>
      {side && <span className="event-side">{side}</span>}
      <Icon name="chevron" className="chev" />
    </Link>
  )
}

// Uploaded banner, or the stage-light artwork when there isn't one
export function ProfileBanner({ src, seed }: { src: string | null | undefined; seed: number }) {
  return src ? (
    <div className="profile-banner">
      <img src={src} alt="" />
    </div>
  ) : (
    <div className={`profile-banner ${stageClass(seed)}`} />
  )
}
