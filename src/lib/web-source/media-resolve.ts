/**
 * @fileoverview Eingebettetes Medium einer Webseite aufloesen und herunterladen.
 *
 * @description
 * Der Secretary kennt yt-dlp. Zwei Wege:
 * - `POST /api/media/resolve` loest die Seiten- oder Player-Adresse zur direkten
 *   Medienadresse auf, laedt aber nichts. Ist das Protokoll http(s), laedt
 *   KnowledgeScout die Datei hier selbst (Groessengrenze, Timeout).
 * - `POST /api/media/download` laedt per yt-dlp (HLS/DASH ueber ffmpeg, z. B.
 *   Rai-Videos) und liefert die Datei; KnowledgeScout nimmt sie entgegen.
 * Kennt yt-dlp die Seite nicht, bleibt als dritter Weg die von der Seite selbst
 * genannte Medienadresse (JSON-LD contentUrl, `<audio src>`), wenn sie direkt
 * Audio/Video liefert. Alles scheitert laut mit Grund — nie ein leeres Ergebnis.
 *
 * @module web-source
 */

import { getSecretaryConfig } from '@/lib/env'
import { fetchWithTimeout } from '@/lib/utils/fetch-with-timeout'
import { parseMediaMetadata, type MediaMetadata } from './media-metadata'
import { sichererAbruf } from './sicherer-abruf'
import { korrelationsHeader, type SecretaryKorrelation } from '@/lib/secretary/korrelation'

export interface ResolvedMedia {
  directUrl: string
  ext: string
  title: string
  /** Sekunden oder null. */
  duration: number | null
  istAudio: boolean
  /** yt-dlp-Protokoll: `https`, `m3u8_native`, `http_dash_segments` … */
  protocol: string
  httpHeaders: Record<string, string>
  extractor: string
  /** Welle K1: Beschreibung, Datum, Kanal, Kapitel, Thumbnail aus yt-dlp; null bei aelterem Secretary ohne Block. */
  metadata: MediaMetadata | null
  /** Groesse der Datei in Bytes laut yt-dlp; null, wenn unbekannt oder der Secretary das Feld noch nicht liefert. */
  filesize: number | null
  /**
   * Teilbereichs-Groesse in Bytes (yt-dlp `http_chunk_size`): gesetzt, wenn die Quelle einen Abruf am Stueck
   * drosselt (YouTube: 10 MiB). null bei gewoehnlichen Dateien — und bei einem Secretary ohne das Feld.
   */
  httpChunkSize: number | null
}

/** Nur eine endliche Zahl groesser 0 zaehlt; alles andere (fehlt, null, 0, Text) ist „unbekannt". */
function positiveZahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) && wert > 0 ? wert : null
}

export interface DownloadedMedia {
  buffer: Buffer
  mimeType: string
  ext: string
}

const DEFAULT_MAX_BYTES = 500 * 1024 * 1024

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/opus', wav: 'audio/wav', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
}

function extFromMime(mime: string): string | undefined {
  const m = mime.toLowerCase().split(';')[0].trim()
  const hit = Object.entries(MIME_BY_EXT).find(([, v]) => v === m)
  return hit?.[0]
}

/** MIME zur Endung; reine Tonspuren in Video-Containern (webm/mp4 ohne Bild) gelten als Audio. */
export function mimeFuer(ext: string, istAudio: boolean, fallback: string): string {
  const base = MIME_BY_EXT[ext]
  if (!base) return fallback
  if (istAudio && base.startsWith('video/')) return `audio/${base.slice('video/'.length)}`
  return base
}

/**
 * Basis-Adresse und Kopfzeilen des Secretary; wirft ohne SECRETARY_SERVICE_URL.
 * `korrelation` (Welle K1): Library und Job fuer die Metrik des Secretary — zuerst
 * gesetzt, damit sie die Auth-Kopfzeilen nicht ueberschreiben kann.
 */
export function secretaryHeaders(korrelation?: SecretaryKorrelation): { baseUrl: string; headers: Record<string, string> } {
  const { baseUrl, apiKey } = getSecretaryConfig()
  if (!baseUrl) throw new Error('SECRETARY_SERVICE_URL fehlt — Medien koennen nicht aufgeloest werden')
  const headers: Record<string, string> = { ...korrelationsHeader(korrelation), 'Content-Type': 'application/json' }
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`
    headers['X-Secretary-Api-Key'] = apiKey
  }
  return { baseUrl, headers }
}

/** Fehler einer Secretary-Antwort mit Code und Meldung aus dem Body. */
export async function secretaryFehler(res: Response, weg: string): Promise<Error> {
  const payload = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
  const msg = payload?.error?.message ?? `HTTP ${res.status}`
  const code = payload?.error?.code ?? 'SECRETARY_ERROR'
  return new Error(`Secretary ${weg}: [${code}] ${msg}`)
}

/** Welle C3: Body eines Medien-Aufrufs — die Video-Anmeldung (cookies.txt) nur, wenn die Person eine hinterlegt hat. */
export function medienAnfrageBody(url: string, cookies: string | null | undefined, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ url, ...extra, ...(cookies && cookies.trim() ? { cookies } : {}) })
}

/** Fragt den Secretary (yt-dlp) nach der direkten Medienadresse einer Seite; `cookies` = Video-Anmeldung der Person. */
export async function resolveMediaViaSecretary(pageUrl: string, cookies: string | null = null, korrelation?: SecretaryKorrelation): Promise<ResolvedMedia> {
  const { baseUrl, headers } = secretaryHeaders(korrelation)
  const res = await fetchWithTimeout(`${baseUrl}/media/resolve`, { method: 'POST', headers, body: medienAnfrageBody(pageUrl, cookies), timeoutMs: 60_000 })
  if (!res.ok) throw await secretaryFehler(res, 'media/resolve')
  const payload = (await res.json().catch(() => null)) as { status?: string; data?: Record<string, unknown> } | null
  if (!payload || payload.status !== 'success' || !payload.data) throw new Error('Secretary media/resolve: Antwort ohne data')
  const d = payload.data
  const directUrl = typeof d['url'] === 'string' ? d['url'] : ''
  if (!directUrl) throw new Error('Secretary media/resolve: Antwort ohne direkte Medienadresse')
  const headersRaw = d['http_headers']
  const httpHeaders: Record<string, string> = {}
  if (headersRaw && typeof headersRaw === 'object') {
    for (const [k, v] of Object.entries(headersRaw as Record<string, unknown>)) if (typeof v === 'string') httpHeaders[k] = v
  }
  return {
    directUrl,
    ext: typeof d['ext'] === 'string' && d['ext'] ? d['ext'].toLowerCase() : 'bin',
    title: typeof d['title'] === 'string' ? d['title'] : '',
    duration: typeof d['duration'] === 'number' ? d['duration'] : null,
    istAudio: d['ist_audio'] === true,
    protocol: typeof d['protocol'] === 'string' ? d['protocol'] : '',
    httpHeaders,
    extractor: typeof d['extractor'] === 'string' ? d['extractor'] : '',
    metadata: parseMediaMetadata(d['metadata']),
    filesize: positiveZahl(d['filesize']),
    httpChunkSize: positiveZahl(d['http_chunk_size']),
  }
}

/** Laesst den Secretary laden (Streams) und nimmt die Datei entgegen. */
export async function downloadMediaViaSecretary(pageUrl: string, maxBytes = DEFAULT_MAX_BYTES, cookies: string | null = null, korrelation?: SecretaryKorrelation): Promise<DownloadedMedia & { duration: number | null; istAudio: boolean }> {
  const { baseUrl, headers } = secretaryHeaders(korrelation)
  const res = await fetchWithTimeout(`${baseUrl}/media/download`, { method: 'POST', headers, body: medienAnfrageBody(pageUrl, cookies), timeoutMs: 15 * 60_000 })
  if (!res.ok) throw await secretaryFehler(res, 'media/download')
  const ext = (res.headers.get('x-media-ext') ?? '').toLowerCase() || 'bin'
  const istAudio = res.headers.get('x-media-is-audio') === 'true'
  const durationRaw = Number(res.headers.get('x-media-duration') ?? '')
  const buffer = Buffer.from(await res.arrayBuffer())
  if (buffer.length === 0) throw new Error('Secretary media/download lieferte 0 Bytes')
  if (buffer.length > maxBytes) throw new Error(`Medium zu gross: ${buffer.length} Bytes (Grenze ${maxBytes})`)
  const mimeType = mimeFuer(ext, istAudio, res.headers.get('content-type')?.split(';')[0].trim() || 'application/octet-stream')
  if (!mimeType.startsWith('audio/') && !mimeType.startsWith('video/')) throw new Error(`Secretary media/download: kein Audio/Video (Endung "${ext}")`)
  return { buffer, mimeType, ext, duration: Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null, istAudio }
}

/** Laedt eine direkte Medienadresse in den Speicher (Groessengrenze, Timeout). */
export async function downloadMedia(
  directUrl: string,
  options: { ext?: string; istAudio?: boolean; httpHeaders?: Record<string, string>; maxBytes?: number; timeoutMs?: number } = {},
): Promise<DownloadedMedia> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  // Die Adresse stammt von der Seite oder aus yt-dlp, also von aussen: sicherer Abruf (keine internen Adressen).
  const res = await sichererAbruf(directUrl, { headers: options.httpHeaders ?? {}, maxBytes, timeoutMs: options.timeoutMs ?? 10 * 60_000 })
  if (res.status < 200 || res.status >= 300) throw new Error(`Medien-Download HTTP ${res.status} fuer ${directUrl.slice(0, 120)}`)
  const contentType = res.headers['content-type'] ?? ''
  const buffer = res.buffer
  if (buffer.length === 0) throw new Error('Medien-Download lieferte 0 Bytes')
  const ext = options.ext && options.ext !== 'bin' ? options.ext : (extFromMime(contentType) ?? 'bin')
  const mimeType = mimeFuer(ext, options.istAudio === true, contentType.split(';')[0].trim() || 'application/octet-stream')
  if (!mimeType.startsWith('audio/') && !mimeType.startsWith('video/')) {
    throw new Error(`Heruntergeladen ist kein Audio/Video (Content-Type "${contentType || 'unbekannt'}", Endung "${ext}")`)
  }
  return { buffer, mimeType, ext }
}

/** Dritter Weg ohne yt-dlp: eine von der Seite genannte Adresse, wenn sie direkt Audio/Video liefert. */
export async function downloadDeclaredMedia(mediaUrl: string, pageUrl: string, maxBytes?: number): Promise<DownloadedMedia> {
  return downloadMedia(mediaUrl, { httpHeaders: { Referer: pageUrl }, maxBytes })
}
