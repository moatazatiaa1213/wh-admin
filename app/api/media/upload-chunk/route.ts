import { NextResponse }     from 'next/server'
import { requireAuth }      from '@/lib/api-auth'
import { uploadMediaChunk } from '@/lib/wp-client'

// One piece of a 4–10MB file (see lib/upload-media.ts). The last piece waits
// while WordPress joins the file and builds its resized copies.
export const maxDuration = 60

const MAX_CHUNK_BYTES = 4 * 1024 * 1024
const MAX_PARTS = 8

export async function POST(req: Request) {
  const auth = await requireAuth()
  if (auth) return auth

  try {
    const formData = await req.formData()
    const chunk    = formData.get('chunk') as File | null
    const uploadId = String(formData.get('upload_id') ?? '')
    const index    = Number(formData.get('index'))
    const total    = Number(formData.get('total'))
    const filename = String(formData.get('filename') ?? '')

    if (
      !chunk || chunk.size === 0 || chunk.size > MAX_CHUNK_BYTES
      || !/^[a-f0-9]{32}$/.test(uploadId)
      || !Number.isInteger(index) || !Number.isInteger(total)
      || total < 1 || total > MAX_PARTS || index < 0 || index >= total
      || !filename
    ) {
      return NextResponse.json({ error: 'Invalid upload chunk' }, { status: 400 })
    }

    const result = await uploadMediaChunk(Buffer.from(await chunk.arrayBuffer()), { uploadId, index, total, filename })
    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
