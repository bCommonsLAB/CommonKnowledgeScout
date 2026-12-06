import { NextRequest, NextResponse } from 'next/server'
import * as fs from 'fs'
import { Readable } from 'stream'
import { auth, currentUser } from '@/lib/auth/server'
import { getMediaDir, getMediaMode } from '@/lib/media/mode'
import { LocalMediaStore, mediaPathSegments } from '@/lib/media/local-media-store'
import { checkMediaAccess } from '@/lib/media/media-access'

/**
 * GET /api/media/{library}/{bereich}/.../{datei}
 *
 * Liefert Dateien der lokalen Medienablage aus (Welle O2, `KS_MEDIA_MODE=lokal`).
 * Die Adressen, die die Ablage vergibt, sind relativ und haengen nicht an Host
 * oder Port. Rechte: siehe `checkMediaAccess` (wie die Lese-Routen der Galerie).
 *
 * Im Modus `azure` gibt es hier nichts: Die Adressen zeigen dann direkt auf
 * Azure Blob, die Route antwortet mit 404.
 *
 * Unterstuetzt einen einfachen `Range`-Bereich (Audio/Video springen).
 */

function rangeOf(header: string | null, size: number): { start: number; end: number } | null | 'invalid' {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid'
  let start: number
  let end: number
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  if (start > end || start >= size) return 'invalid'
  return { start, end }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: rawSegments } = await params

    if (getMediaMode() !== 'lokal') {
      return NextResponse.json({ error: 'Die Medienablage ist nicht lokal (KS_MEDIA_MODE=azure).' }, { status: 404 })
    }

    let segments: string[]
    try {
      segments = mediaPathSegments((rawSegments ?? []).join('/'))
    } catch {
      return NextResponse.json({ error: 'Ungültiger Pfad' }, { status: 400 })
    }

    const { userId } = await auth()
    const user = userId ? await currentUser() : null
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''

    const access = await checkMediaAccess(segments, userEmail)
    if (!access.allowed) {
      const status = access.status ?? 404
      return NextResponse.json({ error: status === 401 ? 'Nicht authentifiziert' : 'Nicht gefunden' }, { status })
    }

    const store = new LocalMediaStore(getMediaDir())
    const mediaPath = segments.join('/')
    const entry = await store.statBlob(mediaPath)
    if (!entry) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

    const headers: Record<string, string> = {
      'Content-Type': entry.contentType ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      // Lokal und je Person geprueft: nicht in geteilten Caches ablegen.
      'Cache-Control': 'private, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    }
    if (entry.lastModified) headers['Last-Modified'] = entry.lastModified.toUTCString()

    const filePath = store.resolve(mediaPath)
    const range = rangeOf(request.headers.get('range'), entry.size)
    if (range === 'invalid') {
      return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${entry.size}` } })
    }
    if (range) {
      const stream = fs.createReadStream(filePath, { start: range.start, end: range.end })
      return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          ...headers,
          'Content-Range': `bytes ${range.start}-${range.end}/${entry.size}`,
          'Content-Length': String(range.end - range.start + 1),
        },
      })
    }
    const stream = fs.createReadStream(filePath)
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: { ...headers, 'Content-Length': String(entry.size) },
    })
  } catch (error) {
    console.error('[api/media] Fehler:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}
