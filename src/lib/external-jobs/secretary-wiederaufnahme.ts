/**
 * @fileoverview Ergebnis eines Secretary-Auftrags nach Abbruch wieder abholen (E10 Punkt 5, 08.12.2026).
 *
 * Gilt fuer den direkten Weg ohne Rueckruf (Desktop-App, `useDirectConnection`):
 * PDF und Office antworten mit 202 und einer Auftragsnummer, das Ergebnis
 * holt die App per Strom (`secretary-sse-client.ts`). Reisst die Verbindung
 * (App zu, Netz weg), endete der Auftrag bisher als `offline_error`, und ein
 * Neustart schickte die Datei noch einmal und zahlte noch einmal.
 *
 * Jetzt merkt sich der Auftrag die Nummer (`parameters.timings.secretary.wiederaufnahme`)
 * samt Adresse des Secretary, bis das Ergebnis an der eigenen Rueckruf-Route
 * angekommen ist. Startet derselbe Auftrag erneut (neu eingereiht, verwaist
 * neu gestartet), fragt die Start-Route zuerst den Secretary:
 * - fertig oder noch in Arbeit → Ergebnis abholen (Strom), nicht neu senden;
 * - unbekannt (404), gescheitert, anderer Secretary, Merker unlesbar → neu
 *   senden; der Grund kommt ins Protokoll des Auftrags, kein stilles Ausweichen.
 * - Secretary nicht erreichbar → Fehler; neu senden ginge genauso wenig.
 *
 * Befund Secretary (08.12.2026): `GET /api/jobs/<id>` liefert jeden Auftrag
 * samt Ergebnis, ohne Ablaufzeit (keine TTL auf `jobs`). Synchrone Wege (Audio,
 * Video, Text) haben keine Nummer; dort hilft nur der Zwischenspeicher des Secretary.
 */
import type { ExternalJob } from '@/types/external-job'
import { getSecretaryConfig } from '@/lib/env'
import { streamSecretaryJob, type ProgressCallback } from './secretary-sse-client'
import { getSecretaryAuthHeaders, resolveSecretaryUrl, type SecretaryUrlConfig } from './secretary-url'

/** Unter `parameters.timings.secretary` (Patch fuer `setSecretaryTiming`). */
export const WIEDERAUFNAHME_FELD = 'wiederaufnahme'

export interface GemerkterSecretaryAuftrag {
  secretaryJobId: string
  /** Adresse des Secretary, der die Nummer vergeben hat (kein Schluessel). */
  basis: string
  gemerktAm: string
}

export type NeuGrund = 'keiner' | 'unlesbar' | 'anderer-secretary' | 'nicht-mehr-da' | 'gescheitert'

export type Wiederaufnahme =
  | { art: 'abgeholt'; secretaryJobId: string; results: Record<string, unknown> }
  | { art: 'neu'; grund: NeuGrund; secretaryJobId?: string }

const KENNUNG = /^[A-Za-z0-9_-]{1,100}$/

/** Adresse des Secretary, an den dieser Auftrag geht (Library-Zugang oder Umgebung). */
export function secretaryBasis(override: SecretaryUrlConfig): string {
  return (override.overrideBaseUrl || getSecretaryConfig().baseUrl).trim().replace(/\/+$/, '')
}

/** Patch zum Merken nach dem 202 des Secretary. */
export function wiederaufnahmeMerken(secretaryJobId: string, override: SecretaryUrlConfig): Record<string, unknown> {
  const merker: GemerkterSecretaryAuftrag = { secretaryJobId, basis: secretaryBasis(override), gemerktAm: new Date().toISOString() }
  return { [WIEDERAUFNAHME_FELD]: merker }
}

/** Patch zum Vergessen, sobald das Ergebnis angekommen ist. */
export const WIEDERAUFNAHME_VERGESSEN: Readonly<Record<string, null>> = { [WIEDERAUFNAHME_FELD]: null }

/** Der gemerkte Auftrag; `null` ohne Merker, `unlesbar` bei falscher Form. */
export function gemerkterSecretaryAuftrag(job: Pick<ExternalJob, 'parameters'>): GemerkterSecretaryAuftrag | null | 'unlesbar' {
  const timings = (job.parameters as { timings?: { secretary?: Record<string, unknown> } } | undefined)?.timings
  const roh = timings?.secretary?.[WIEDERAUFNAHME_FELD]
  if (roh === undefined || roh === null) return null
  const m = roh as Partial<GemerkterSecretaryAuftrag>
  if (typeof m.secretaryJobId !== 'string' || !KENNUNG.test(m.secretaryJobId) || typeof m.basis !== 'string' || typeof m.gemerktAm !== 'string') {
    return 'unlesbar'
  }
  return { secretaryJobId: m.secretaryJobId, basis: m.basis, gemerktAm: m.gemerktAm }
}

type StatusAntwort = { gefunden: false } | { gefunden: true; status: string }

async function statusFragen(secretaryJobId: string, override: SecretaryUrlConfig): Promise<StatusAntwort> {
  const url = resolveSecretaryUrl(`/api/jobs/${secretaryJobId}`, override)
  let antwort: Response
  try {
    antwort = await fetch(url, { headers: getSecretaryAuthHeaders(override), cache: 'no-store', signal: AbortSignal.timeout(30_000) })
  } catch (error) {
    throw new Error(`Secretary nicht erreichbar beim Abholen von Auftrag ${secretaryJobId}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (antwort.status === 404) return { gefunden: false }
  if (!antwort.ok) throw new Error(`Secretary antwortet ${antwort.status} beim Abholen von Auftrag ${secretaryJobId}.`)
  const status = ((await antwort.json().catch(() => null)) as { data?: { status?: unknown } } | null)?.data?.status
  if (typeof status !== 'string') throw new Error(`Secretary nennt für Auftrag ${secretaryJobId} keinen Status.`)
  return { gefunden: true, status }
}

/**
 * Versucht, das Ergebnis eines gemerkten Auftrags abzuholen. Ohne Merker
 * oder wenn der Secretary ihn nicht mehr fuehrt: `neu` mit Grund.
 */
export async function secretaryAuftragWiederaufnehmen(
  job: Pick<ExternalJob, 'parameters'>,
  override: SecretaryUrlConfig,
  onProgress?: ProgressCallback,
): Promise<Wiederaufnahme> {
  const gemerkt = gemerkterSecretaryAuftrag(job)
  if (gemerkt === null) return { art: 'neu', grund: 'keiner' }
  if (gemerkt === 'unlesbar') return { art: 'neu', grund: 'unlesbar' }
  const { secretaryJobId } = gemerkt
  if (gemerkt.basis !== secretaryBasis(override)) return { art: 'neu', grund: 'anderer-secretary', secretaryJobId }

  const stand = await statusFragen(secretaryJobId, override)
  if (!stand.gefunden) return { art: 'neu', grund: 'nicht-mehr-da', secretaryJobId }
  switch (stand.status) {
    case 'failed':
      return { art: 'neu', grund: 'gescheitert', secretaryJobId }
    case 'pending':
    case 'processing':
    case 'completed': {
      // Der Strom liefert bei einem fertigen Auftrag sofort das Ergebnis, sonst wartet er.
      const results = await streamSecretaryJob(secretaryJobId, onProgress, override)
      return { art: 'abgeholt', secretaryJobId, results }
    }
    default:
      throw new Error(`Unbekannter Status des Secretary-Auftrags ${secretaryJobId}: ${stand.status}`)
  }
}
