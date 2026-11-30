const DEFAULT_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const TIMEOUT_MS = 5000
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 500
const MAX_RESULTS = 5

export const MIN_QUERY_LENGTH = 2
export const MAX_QUERY_LENGTH = 100

export interface Place {
  name: string
  region: string | null
  country: string | null
  latitude: number
  longitude: number
  label: string
}

export class GeocodeError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const cache = new Map<string, { expires: number; places: Place[] }>()
const inflight = new Map<string, Promise<Place[]>>()

export function normalizeQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length < MIN_QUERY_LENGTH || cleaned.length > MAX_QUERY_LENGTH) return null
  return cleaned
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function parsePlaces(body: unknown): Place[] {
  const results = (body as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []

  const places: Place[] = []
  for (const item of results) {
    const row = item as Record<string, unknown> | null
    if (!row || typeof row !== 'object') continue

    const name = optionalText(row.name)
    const latitude = row.latitude
    const longitude = row.longitude
    if (!name) continue
    if (typeof latitude !== 'number' || !Number.isFinite(latitude)) continue
    if (typeof longitude !== 'number' || !Number.isFinite(longitude)) continue
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue

    const region = optionalText(row.admin1)
    const country = optionalText(row.country)
    places.push({
      name,
      region,
      country,
      latitude,
      longitude,
      label: [name, region, country].filter(Boolean).join(', '),
    })
    if (places.length === MAX_RESULTS) break
  }
  return places
}

async function fetchPlaces(query: string): Promise<Place[]> {
  const url = new URL(process.env.GEOCODING_API_URL || DEFAULT_URL)
  url.searchParams.set('name', query)
  url.searchParams.set('count', String(MAX_RESULTS))
  url.searchParams.set('language', 'en')
  url.searchParams.set('format', 'json')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': 'wig-final-project' },
    })
    if (!res.ok) throw new GeocodeError('Geocoding service is unavailable', 502)
    return parsePlaces(await res.json())
  } catch (err) {
    if (err instanceof GeocodeError) throw err
    if ((err as { name?: string }).name === 'AbortError') {
      throw new GeocodeError('Geocoding service timed out', 504)
    }
    throw new GeocodeError('Geocoding service is unavailable', 502)
  } finally {
    clearTimeout(timer)
  }
}

export async function geocodeCity(query: string): Promise<Place[]> {
  const key = query.toLowerCase()

  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.places
  if (hit) cache.delete(key)

  const pending = inflight.get(key)
  if (pending) return pending

  const request = fetchPlaces(query)
    .then((places) => {
      if (cache.size >= CACHE_MAX_ENTRIES) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) cache.delete(oldest)
      }
      cache.set(key, { expires: Date.now() + CACHE_TTL_MS, places })
      return places
    })
    .finally(() => {
      inflight.delete(key)
    })

  inflight.set(key, request)
  return request
}