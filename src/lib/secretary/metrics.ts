/**
 * @fileoverview Messwerte des Secretary lesen (Welle K1, 29.11.2026).
 *
 * Ruft `GET /api/metrics` des Secretary: Verbrauch aus `request_metrics` zu den
 * Kennungen, die KnowledgeScout an jedem Aufruf mitschickt (`korrelation.ts`).
 * Summen je Prozessor und Modell, auf Wunsch die Eintraege. Nur Kennungen und
 * Zahlen.
 *
 * Kein Preis wird hier ergaenzt oder geschaetzt: `cost: null` des Secretary
 * heisst „kein Preis bekannt" und bleibt `null`. Passt die Antwort nicht zum
 * erwarteten Aufbau, wirft die Funktion — sie liefert nie eine leere Summe
 * anstelle eines Fehlers. Einzelne Eintraege mit unerwartetem Aufbau brechen
 * die Antwort nicht ab: Sie stehen mit Grund in `fehlerhafteEintraege`.
 */

import { z } from 'zod'
import { fetchWithTimeout } from '@/lib/utils/fetch-with-timeout'
import { getSecretaryConfig } from '@/lib/env'
import { SECRETARY_USAGE_ZEILE } from '@/lib/verbrauch/erschliessung-typen'

/**
 * Kostenstatus des Secretary: known = Preis gemeldet, partial = Untergrenze, unknown = kein Preis,
 * cache = aus dem Speicher, free = der Weg arbeitet ohne Modell (seit Welle K3).
 */
const KOSTENSTATUS = z.enum(['known', 'partial', 'unknown', 'cache', 'free'])
export type SecretaryKostenStatus = z.infer<typeof KOSTENSTATUS>

const SUMME = z.object({
  requests: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative(),
  cost: z.number().nullable(),
  cost_currency: z.string(),
  /** `null` nur bei einer Summe ohne Eintraege. */
  cost_status: KOSTENSTATUS.nullable(),
  cost_status_counts: z.object({
    known: z.number().int(), partial: z.number().int(), unknown: z.number().int(), cache: z.number().int(),
    /** Fehlt bei einem Secretary vor Welle K3. */
    free: z.number().int().optional(),
  }),
})

const GRUPPE = SUMME.extend({ processor: z.string(), models: z.array(z.string()) })

const EINTRAG = z.object({
  timestamp: z.string().nullable(),
  process_id: z.string(),
  processor: z.string(),
  endpoint: z.string().nullable(),
  status: z.string(),
  async_processing: z.boolean(),
  from_cache: z.boolean().nullable(),
  duration_seconds: z.number(),
  models: z.array(z.string()),
  total_tokens: z.number().int(),
  cost: z.number().nullable(),
  cost_currency: z.string(),
  cost_status: KOSTENSTATUS,
  priced_requests: z.number().int().nullable(),
  unpriced_requests: z.number().int().nullable(),
  /** Je Modell-Aufruf eine Zeile (seit Welle K3); `null` oder fehlend bei aelteren Eintraegen. */
  requests: z.array(SECRETARY_USAGE_ZEILE).nullable().optional(),
  correlation: z.record(z.string(), z.string()),
})

const ANTWORT = z.object({
  status: z.literal('success'),
  data: z.object({
    filter: z.object({
      library_id: z.string().nullable(), job_id: z.string().nullable(),
      from: z.string().nullable(), to: z.string().nullable(), processor: z.string().nullable(),
    }),
    totals: SUMME,
    groups: z.array(GRUPPE),
    // Je Eintrag einzeln geprueft (siehe `pruefeEintraege`): Ein kaputter Eintrag verwirft nicht die ganze Seite.
    entries: z.array(z.unknown()).optional(),
    paging: z.object({ offset: z.number().int(), limit: z.number().int(), next_offset: z.number().int().nullable() }).optional(),
  }),
})

/** Ein Eintrag der Antwort, der nicht dem erwarteten Aufbau entspricht — uebersprungen, nicht verschluckt. */
export interface FehlerhafterMesswert {
  /** `process_id`, soweit lesbar. */
  prozessId: string | null
  grund: string
}

export type SecretaryMesswerte = Omit<z.infer<typeof ANTWORT>['data'], 'entries'> & {
  entries?: SecretaryMesswertEintrag[]
  /** Nur mit `entries`: Eintraege mit unerwartetem Aufbau, mit Grund. Leer, wenn alle lesbar sind. */
  fehlerhafteEintraege?: FehlerhafterMesswert[]
}
export type SecretaryMesswertSumme = z.infer<typeof SUMME>
export type SecretaryMesswertEintrag = z.infer<typeof EINTRAG>

export interface SecretaryMesswerteAnfrage {
  libraryId?: string
  /** Job-Kennung von KnowledgeScout (External-Job), nicht die des Secretary. */
  jobId?: string
  /** ISO-8601, einschliesslich. */
  from?: string
  /** ISO-8601, ausschliesslich. */
  to?: string
  processor?: string
  includeEntries?: boolean
  limit?: number
  offset?: number
  /** Library-eigener Secretary (Desktop-Modus); sonst die Umgebung. */
  overrideBaseUrl?: string
  overrideApiKey?: string
  /** Tests injizieren einen Fetch. */
  fetchImpl?: typeof fetch
}

/** Prueft jeden Eintrag einzeln; ein unlesbarer wird mit Kennung und Grund gemeldet. */
function pruefeEintraege(roh: ReadonlyArray<unknown>): { entries: SecretaryMesswertEintrag[]; fehlerhaft: FehlerhafterMesswert[] } {
  const entries: SecretaryMesswertEintrag[] = []
  const fehlerhaft: FehlerhafterMesswert[] = []
  for (const eintrag of roh) {
    const parsed = EINTRAG.safeParse(eintrag)
    if (parsed.success) { entries.push(parsed.data); continue }
    const stelle = parsed.error.issues[0]
    const id = typeof eintrag === 'object' && eintrag !== null ? (eintrag as { process_id?: unknown }).process_id : undefined
    fehlerhaft.push({ prozessId: typeof id === 'string' && id !== '' ? id : null, grund: `${stelle?.path.join('.') || 'Wurzel'}: ${stelle?.message ?? 'unbekannt'}` })
  }
  return { entries, fehlerhaft }
}

/** Query-String der Route; leere Angaben werden nicht gesendet. */
export function messwerteQuery(a: SecretaryMesswerteAnfrage): string {
  const q = new URLSearchParams()
  if (a.libraryId) q.set('library_id', a.libraryId)
  if (a.jobId) q.set('job_id', a.jobId)
  if (a.from) q.set('from', a.from)
  if (a.to) q.set('to', a.to)
  if (a.processor) q.set('processor', a.processor)
  if (a.includeEntries) q.set('include_entries', 'true')
  if (a.limit !== undefined) q.set('limit', String(a.limit))
  if (a.offset !== undefined) q.set('offset', String(a.offset))
  return q.toString()
}

/** Liest die Messwerte; wirft mit Code und Meldung des Secretary, wenn er ablehnt. */
export async function leseSecretaryMesswerte(a: SecretaryMesswerteAnfrage): Promise<SecretaryMesswerte> {
  const env = getSecretaryConfig()
  const baseUrl = (a.overrideBaseUrl || env.baseUrl || '').replace(/\/$/, '')
  const apiKey = a.overrideApiKey || env.apiKey
  if (!baseUrl) throw new Error('SECRETARY_SERVICE_URL fehlt — Messwerte koennen nicht gelesen werden')
  if (!apiKey) throw new Error('SECRETARY_SERVICE_API_KEY fehlt — Messwerte koennen nicht gelesen werden')

  const url = `${baseUrl}/metrics?${messwerteQuery(a)}`
  const init = {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}`, 'X-Secretary-Api-Key': apiKey },
  }
  const res = a.fetchImpl ? await a.fetchImpl(url, init) : await fetchWithTimeout(url, { ...init, timeoutMs: 60_000 })
  if (res.status === 404 || res.status === 405) {
    throw new Error('Secretary kennt GET /api/metrics nicht — Welle K1 (CommonSecretaryServices) ist dort noch nicht ausgerollt')
  }
  const json: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const err = json && typeof json === 'object' ? (json as { error?: { code?: unknown; message?: unknown } }).error : undefined
    const code = typeof err?.code === 'string' ? err.code : `HTTP_${res.status}`
    const message = typeof err?.message === 'string' ? err.message : `Secretary antwortete mit ${res.status}`
    throw new Error(`Secretary metrics: [${code}] ${message}`)
  }
  const parsed = ANTWORT.safeParse(json)
  if (!parsed.success) {
    const stelle = parsed.error.issues[0]
    throw new Error(`Secretary metrics: Antwort hat nicht den erwarteten Aufbau (${stelle?.path.join('.') || 'Wurzel'}: ${stelle?.message ?? 'unbekannt'})`)
  }
  const { entries: roh, ...daten } = parsed.data.data
  if (roh === undefined) return daten
  const { entries, fehlerhaft } = pruefeEintraege(roh)
  return { ...daten, entries, fehlerhafteEintraege: fehlerhaft }
}
