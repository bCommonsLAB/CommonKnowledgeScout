/**
 * @fileoverview Ergebnis eines Secretary-Auftrags nach Abbruch wieder abholen (aus PR #598, Welle T2).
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
 *
 * Welle T2: Auf dem Geraet laeuft ein Auftrag einer verbundenen Library mit
 * einem Ticket der Web-Instanz. Dann traegt der Merker den Abholschluessel des
 * Auftrags (`abholschluessel`), und `geraetAuftragWiederaufnehmen` fragt damit
 * statt mit dem Dienst-Schluessel. Ein Merker mit Abholschluessel passt nie zum
 * Dienst-Schluessel und umgekehrt (`anderer-zugang`): kein stilles Wechseln.
 * Der Abholschluessel oeffnet nur diesen einen Auftrag; der Merker liegt in der
 * Datenbank des Geraets und geht nicht ueber die Leitung (`fern-auftrag-leitung.ts`
 * laesst `parameters` weg). Nach dem Abholen loescht der Secretary den
 * Auftrag, der Schluessel ist dann wertlos.
 */
import type { ExternalJob } from '@/types/external-job'
import { getSecretaryConfig } from '@/lib/env'
import { ABHOL_KOPF } from '@/lib/geraete/secretary-ticket-format'
import { auftragAbholen, auftragsStand, type AbholErgebnis, type WartenOptionen } from './secretary-auftrag-abholen'
import { streamSecretaryJob, type ProgressCallback } from './secretary-sse-client'
import { getSecretaryAuthHeaders, resolveSecretaryUrl, type SecretaryUrlConfig } from './secretary-url'

/** Unter `parameters.timings.secretary` (Patch fuer `setSecretaryTiming`). */
export const WIEDERAUFNAHME_FELD = 'wiederaufnahme'

export interface GemerkterSecretaryAuftrag {
  secretaryJobId: string
  /** Adresse des Secretary, der die Nummer vergeben hat (kein Schluessel). */
  basis: string
  gemerktAm: string
  /** Nur bei einem Auftrag mit Ticket (Welle T2): Abholschluessel dieses Auftrags. */
  abholschluessel?: string
}

export type NeuGrund = 'keiner' | 'unlesbar' | 'anderer-secretary' | 'anderer-zugang' | 'nicht-mehr-da' | 'gescheitert'

export type Wiederaufnahme =
  | { art: 'abgeholt'; secretaryJobId: string; results: Record<string, unknown> }
  | { art: 'neu'; grund: NeuGrund; secretaryJobId?: string }

const KENNUNG = /^[A-Za-z0-9_-]{1,100}$/
const ABHOLSCHLUESSEL = /^[A-Za-z0-9_-]{16,200}$/

/** Adresse des Secretary, an den dieser Auftrag geht (Library-Zugang oder Umgebung). */
export function secretaryBasis(override: SecretaryUrlConfig): string {
  return (override.overrideBaseUrl || getSecretaryConfig().baseUrl).trim().replace(/\/+$/, '')
}

/**
 * Patch zum Merken nach dem 202 des Secretary. `basis` ist die Adresse des
 * Secretary (`secretaryBasis` oder die Adresse aus dem Ticket).
 */
export function wiederaufnahmeMerken(secretaryJobId: string, basis: string, abholschluessel?: string): Record<string, unknown> {
  const merker: GemerkterSecretaryAuftrag = {
    secretaryJobId, basis: basis.trim().replace(/\/+$/, ''), gemerktAm: new Date().toISOString(),
    ...(abholschluessel === undefined ? {} : { abholschluessel }),
  }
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
  if (m.abholschluessel !== undefined && (typeof m.abholschluessel !== 'string' || !ABHOLSCHLUESSEL.test(m.abholschluessel))) return 'unlesbar'
  const merker: GemerkterSecretaryAuftrag = { secretaryJobId: m.secretaryJobId, basis: m.basis, gemerktAm: m.gemerktAm }
  return m.abholschluessel === undefined ? merker : { ...merker, abholschluessel: m.abholschluessel }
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
  if (gemerkt.abholschluessel !== undefined) return { art: 'neu', grund: 'anderer-zugang', secretaryJobId }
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

export type GeraetWiederaufnahme =
  | { art: 'abgeholt'; secretaryJobId: string; basis: string; abholung: AbholErgebnis }
  | { art: 'neu'; grund: NeuGrund; secretaryJobId?: string }

/** Wie das Geraet abholt: mit Ticket (Abholschluessel im Merker) oder beim eigenen Secretary. */
export type GeraetAbholZugang =
  | { art: 'ticket-web-instanz' }
  | { art: 'eigener-secretary'; adresse: string; kopf: Record<string, string> }

/**
 * Wie `secretaryAuftragWiederaufnehmen`, fuer einen Auftrag auf dem Geraet
 * (`secretary-vom-geraet.ts`), mit Statusabfrage statt Strom. Mit Ticket
 * fragt es mit dem gemerkten Abholschluessel bei der gemerkten Adresse; ein
 * Merker ohne Abholschluessel ist `anderer-zugang`. Beim eigenen Secretary
 * ist es umgekehrt, und die Adresse muss gleich sein.
 */
export async function geraetAuftragWiederaufnehmen(
  job: Pick<ExternalJob, 'parameters'>,
  zugang: GeraetAbholZugang,
  warten?: Partial<WartenOptionen>,
  onProgress?: (prozent: number, meldung: string) => void,
): Promise<GeraetWiederaufnahme> {
  const gemerkt = gemerkterSecretaryAuftrag(job)
  if (gemerkt === null) return { art: 'neu', grund: 'keiner' }
  if (gemerkt === 'unlesbar') return { art: 'neu', grund: 'unlesbar' }
  const { secretaryJobId, basis, abholschluessel } = gemerkt
  let kopf: Record<string, string>
  if (zugang.art === 'ticket-web-instanz') {
    if (abholschluessel === undefined) return { art: 'neu', grund: 'anderer-zugang', secretaryJobId }
    kopf = { [ABHOL_KOPF]: abholschluessel }
  } else {
    if (abholschluessel !== undefined) return { art: 'neu', grund: 'anderer-zugang', secretaryJobId }
    if (basis !== zugang.adresse.trim().replace(/\/+$/, '')) return { art: 'neu', grund: 'anderer-secretary', secretaryJobId }
    kopf = zugang.kopf
  }
  const abholen = { basis, secretaryJobId, kopf, ticket: zugang.art === 'ticket-web-instanz' }
  const stand = await auftragsStand(abholen)
  if (!stand.gefunden) return { art: 'neu', grund: 'nicht-mehr-da', secretaryJobId }
  if (stand.status === 'failed') return { art: 'neu', grund: 'gescheitert', secretaryJobId }
  return { art: 'abgeholt', secretaryJobId, basis, abholung: await auftragAbholen({ ...abholen, warten, onProgress }) }
}
