import { sql } from 'kysely'
import { db } from '../db'
import type { UploadKind } from '../types/db'

export const MAX_BYTES: Record<UploadKind, number> = {
  image: 3 * 1024 * 1024, // avatars and banners
  audio: 8 * 1024 * 1024, // short song clips
}
export const MAX_UPLOAD_BYTES = Math.max(MAX_BYTES.image, MAX_BYTES.audio)

// ---------- Storage budget ----------
// Files are stored in Postgres, and Render's free database holds 1 GB in
// total (tables, indexes and all). These limits keep us well under that.

const mb = (name: string, fallback: number) => (Number(process.env[name]) || fallback) * 1024 * 1024

// Post photos are compressed in the browser first, so this is generous
export const MAX_POST_IMAGE_BYTES = 600 * 1024
// Everything one person can have stored (avatar, banner, clips, photos)
export const USER_QUOTA_BYTES = mb('UPLOAD_USER_QUOTA_MB', 25)
// New uploads are refused once the whole database reaches this size
export const DATABASE_SIZE_LIMIT_BYTES = mb('DATABASE_SIZE_LIMIT_MB', 850)

// Returns an error message when storing `size` more bytes for this user would
// go over a limit, or null when it fits.
export async function checkStorage(ownerId: number, size: number): Promise<string | null> {
  const used = await db
    .selectFrom('upload')
    .select((eb) => eb.fn.coalesce(eb.fn.sum<string>('size_bytes'), eb.val('0')).as('total'))
    .where('owner_id', '=', ownerId)
    .executeTakeFirstOrThrow()
  if (Number(used.total) + size > USER_QUOTA_BYTES) {
    const usedMb = (Number(used.total) / 1024 / 1024).toFixed(1)
    return `You've used ${usedMb} of your ${USER_QUOTA_BYTES / 1024 / 1024} MB of storage. Delete a photo or clip to make room.`
  }

  const { rows } = await sql<{ size: string }>`select pg_database_size(current_database()) as size`.execute(db)
  if (Number(rows[0].size) + size > DATABASE_SIZE_LIMIT_BYTES) {
    console.warn(`Upload refused: database is ${rows[0].size} bytes, limit ${DATABASE_SIZE_LIMIT_BYTES}`)
    return 'Storage is full right now, so uploads are paused. Please try again later.'
  }
  return null
}

// SQL condition: true when nothing points at upload `u` any more
function unusedUpload() {
  return sql<boolean>`
    not exists (select 1 from users where avatar_upload_id = u.upload_id or banner_upload_id = u.upload_id)
    and not exists (select 1 from artist_track where upload_id = u.upload_id)
    and not exists (select 1 from post where image_upload_id = u.upload_id)
  `
}

// Deletes uploads nothing uses that are older than an hour: photos picked for
// a post that was never sent, pictures from deleted posts or concerts, etc.
// (The hour gives someone time to finish writing the post they uploaded for.)
export async function sweepOrphanUploads() {
  const result = await sql`
    delete from upload u
    where u.created_at < now() - interval '1 hour' and ${unusedUpload()}
  `.execute(db)
  const n = Number(result.numAffectedRows ?? 0)
  if (n > 0) console.log(`Removed ${n} unused upload${n === 1 ? '' : 's'}`)
}

// Runs the sweep now and then every hour
export function scheduleUploadSweep() {
  const run = () => sweepOrphanUploads().catch((err) => console.error('upload sweep failed:', err))
  run()
  setInterval(run, 60 * 60_000).unref()
}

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
  await sql`delete from upload u where u.upload_id = ${uploadId} and ${unusedUpload()}`.execute(db)
}