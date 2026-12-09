export const TOKEN_KEY = 'token'

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY)

  const res = await fetch('/api' + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  })

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body.error) message = body.error
    } catch {
      // response had no JSON body
    }
    throw new Error(message)
  }

  return res.json() as Promise<T>
}

export type Uploaded = { upload_id: number; url: string; kind: 'image' | 'audio'; mime_type: string }

// Sends a file's raw bytes to /api/uploads. The server checks what the file
// really is, so the Content-Type here is only a hint.
export async function uploadFile(file: Blob): Promise<Uploaded> {
  const token = localStorage.getItem(TOKEN_KEY)
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `Upload failed (${res.status})`)
  return body as Uploaded
}
