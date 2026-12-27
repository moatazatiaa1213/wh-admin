// Uploads a file to the WordPress Media Library through the admin's API.
// Vercel caps a request at ~4.5MB, so files up to 4MB go in one request and
// files up to 10MB go in 3MB pieces that the WP plugin joins back together.

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024
const SINGLE_REQUEST_BYTES   = 4 * 1024 * 1024
const CHUNK_BYTES            = 3 * 1024 * 1024

type UploadResult = { id?: number; url?: string; error?: string }

async function readJson(res: Response): Promise<UploadResult> {
  try {
    return await res.json()
  } catch {
    // A non-JSON response means the platform rejected the request before
    // our route ran (e.g. over the host's body-size limit).
    throw new Error('Upload failed — the file may be too large. Please try again or use a smaller file.')
  }
}

export async function uploadMedia(file: File): Promise<{ id?: number; url: string }> {
  if (file.size > MAX_MEDIA_BYTES) {
    throw new Error(`This file is ${(file.size / 1024 / 1024).toFixed(1)}MB — the limit is 10MB.`)
  }

  if (file.size <= SINGLE_REQUEST_BYTES) {
    const fd = new FormData()
    fd.append('file', file)
    const res  = await fetch('/api/media/upload', { method: 'POST', body: fd })
    const data = await readJson(res)
    if (!res.ok) throw new Error(data.error ?? 'Upload failed')
    return { id: data.id, url: data.url ?? '' }
  }

  const total    = Math.ceil(file.size / CHUNK_BYTES)
  const uploadId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  let last: UploadResult = {}
  for (let index = 0; index < total; index++) {
    const fd = new FormData()
    fd.append('upload_id', uploadId)
    fd.append('index', String(index))
    fd.append('total', String(total))
    fd.append('filename', file.name)
    fd.append('chunk', file.slice(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES), 'chunk')
    const res = await fetch('/api/media/upload-chunk', { method: 'POST', body: fd })
    last = await readJson(res)
    if (!res.ok) throw new Error(last.error ?? 'Upload failed')
  }
  if (!last.url) throw new Error('Upload did not complete, please try again.')
  return { id: last.id, url: last.url }
}
