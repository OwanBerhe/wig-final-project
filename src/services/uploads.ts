import { db } from '../db'
import type { UploadKind } from '../types/db'

export const MAX_BYTES: Record<UploadKind, number> = {
  image: 3 * 1024 * 1024, // avatars and banners
  audio: 8 * 1024 * 1024, // short song clips
}
export const MAX_UPLOAD_BYTES = Math.max(MAX_BYTES.image, MAX_BYTES.audio)

const ascii = (buf: Buffer, start: number, end: number) => buf.subarray(start, end).toString('latin1')


// Content-Type is never trusted, and anything not on this list (SVG, HTML,
// scripts) is refused, so an upload can't run code when it is served back.
export function sniff(buf: Buffer): { kind: UploadKind; mime: string } | null {
  if (buf.length < 12) return null
  // Images
  if (buf[0] === 0x89 && ascii(buf, 1, 4) === 'PNG') return { kind: 'image', mime: 'image/png' }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', mime: 'image/jpeg' }
  if (ascii(buf, 0, 6) === 'GIF87a' || ascii(buf, 0, 6) === 'GIF89a') return { kind: 'image', mime: 'image/gif' }
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return { kind: 'image', mime: 'image/webp' }
  // Audio
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WAVE') return { kind: 'audio', mime: 'audio/wav' }
  if (ascii(buf, 0, 4) === 'OggS') return { kind: 'audio', mime: 'audio/ogg' }
  if (ascii(buf, 0, 4) === 'fLaC') return { kind: 'audio', mime: 'audio/flac' }
  if (ascii(buf, 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { kind: 'audio', mime: 'audio/mpeg' }
  }
  if (ascii(buf, 4, 8) === 'ftyp' && ['M4A ', 'M4B ', 'mp42', 'isom', 'dash'].includes(ascii(buf, 8, 12))) {
    return { kind: 'audio', mime: 'audio/mp4' }
  }
  return null
}

export function uploadUrl(uploadId: number | null | undefined): string | null {
  return uploadId ? `/api/uploads/${uploadId}` : null
}

// True when the upload exists, belongs to ownerId and is the right kind
export async function ownsUpload(uploadId: number, ownerId: number, kind: UploadKind) {
  const row = await db
    .selectFrom('upload')
    .select('upload_id')
    .where('upload_id', '=', uploadId)
    .where('owner_id', '=', ownerId)
    .where('kind', '=', kind)
    .executeTakeFirst()
  return !!row
}

// Deletes an upload nothing points at any more 
export async function deleteIfUnused(uploadId: number | null | undefined) {
  if (!uploadId) return
  const inUse = await db
    .selectFrom('users')
    .select('user_id')
    .where((eb) => eb.or([eb('avatar_upload_id', '=', uploadId), eb('banner_upload_id', '=', uploadId)]))
    .executeTakeFirst()
  const track = await db
    .selectFrom('artist_track')
    .select('track_id')
    .where('upload_id', '=', uploadId)
    .executeTakeFirst()
  if (!inUse && !track) await db.deleteFrom('upload').where('upload_id', '=', uploadId).execute()
}