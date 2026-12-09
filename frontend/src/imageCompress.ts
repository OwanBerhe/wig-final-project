// Shrinks a photo in the browser before it is uploaded. Files are stored in
// the database, which has a 1 GB limit, so a 5 MB phone photo becomes a
// ~200-500 KB image that still looks good on screen.

type Options = {
  // Longest side, in pixels
  maxEdge: number
  // Try lower quality until the result fits under this size
  maxBytes: number
}

export const POST_PHOTO: Options = { maxEdge: 1600, maxBytes: 500 * 1024 }
export const AVATAR: Options = { maxEdge: 512, maxBytes: 150 * 1024 }
export const BANNER: Options = { maxEdge: 1600, maxBytes: 400 * 1024 }

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

export async function compressImage(file: File, { maxEdge, maxBytes }: Options): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file')

  let bitmap: ImageBitmap
  try {
    // Respects the phone's rotation setting so photos aren't sideways
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error("That image couldn't be opened. Try a JPEG or PNG.")
  }

  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser could not process this image')
  // White behind transparent PNGs, since JPEG has no transparency
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  // WebP is smaller; some browsers can't encode it and hand back PNG instead
  const probe = await toBlob(canvas, 'image/webp', 0.8)
  const type = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg'

  for (const quality of [0.82, 0.72, 0.6, 0.5, 0.4]) {
    const blob = await toBlob(canvas, type, quality)
    if (blob && blob.size <= maxBytes) return blob
  }
  throw new Error('This image is too detailed to shrink enough. Try cropping it or choosing another.')
}
