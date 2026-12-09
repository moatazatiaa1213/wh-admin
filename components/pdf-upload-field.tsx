'use client'

import { useState, useRef } from 'react'
import { Upload, X, Loader2, FileText, ExternalLink } from 'lucide-react'

// Vercel caps request bodies at ~4.5MB, and unlike photos a PDF can't be
// shrunk in the browser — bigger files have to go through WP Admin → Media.
const MAX_PDF_BYTES = 4 * 1024 * 1024

interface Props {
  value: string
  onChange: (url: string) => void
}

function fileNameFromUrl(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || url)
  } catch {
    return url
  }
}

export function PdfUploadField({ value, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError]         = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setError('')
    if (file.type !== 'application/pdf') {
      setError('Please choose a PDF file.')
      return
    }
    if (file.size > MAX_PDF_BYTES) {
      setError(`This PDF is ${(file.size / 1024 / 1024).toFixed(1)}MB (over 4MB). Upload it in WP Admin → Media, then paste its link below.`)
      return
    }
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/media/upload', { method: 'POST', body: fd })
      let data: { url?: string; error?: string }
      try {
        data = await res.json()
      } catch {
        throw new Error('Upload failed — the file may be too large. Upload it in WP Admin → Media and paste its link below.')
      }
      if (!res.ok) throw new Error(data.error ?? 'Upload failed')
      onChange(data.url ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-2">
      {value && (
        <div className="flex items-center gap-3 rounded-lg border border-[#1c1c1c] bg-zinc-900 px-3 py-2.5">
          <FileText size={18} className="text-red-400 shrink-0" />
          <span className="flex-1 truncate text-sm text-zinc-300" title={value}>{fileNameFromUrl(value)}</span>
          <a
            href={value}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
          >
            <ExternalLink size={12} /> View
          </a>
          <button
            type="button"
            onClick={() => onChange('')}
            title="Remove PDF"
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="url"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="Or paste a PDF link…"
          className="flex-1 bg-[#09090b] border border-[#1c1c1c] rounded-md px-3 py-2 text-sm
            text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-zinc-800 border border-[#1c1c1c]
            text-sm text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700
            transition-colors disabled:opacity-40 cursor-pointer"
        >
          {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
          {uploading ? 'Uploading…' : value ? 'Replace PDF' : 'Upload PDF'}
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
      />

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
