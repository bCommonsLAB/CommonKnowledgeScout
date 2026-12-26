/**
 * @fileoverview Ein Auftrag ohne die Inhalte seiner Quelle (bewusstes Loeschen,
 * shadow-twin-contracts §10). Reine Funktionen, gelten fuer beide Umsetzungen.
 *
 * Bleibt: wer, wann, was, Status, Schritte, Zeiten und Einstellungen. Geht:
 * ausgelesener Text, Transformationsergebnis, Protokolltexte, Trace-Attribute.
 * Die Liste nennt, was BLEIBT: Ein neues oder altes Feld, das hier niemand
 * kennt, faellt weg, statt unbemerkt Text zu behalten. Der Verbrauch liegt in
 * einer eigenen Sammlung und ist nicht betroffen.
 */
import { isDeepStrictEqual } from 'node:util'

type Doc = Record<string, unknown>

const BLEIBT: ReadonlySet<string> = new Set([
  '_id', 'jobId', 'jobSecretHash', 'job_type', 'operation', 'worker', 'status', 'workerPoolId', 'workerStartAttempts',
  'startLock', 'workerId', 'claimedAt', 'restartRequeues', 'libraryId', 'userEmail', 'providerScope', 'correlation',
  'processId', 'result', 'steps', 'parameters', 'ingestion', 'shadowTwinState', 'quellkennung', 'createdAt',
  'updatedAt', 'error', 'trace',
])

/** Felder, an denen ein nicht bereinigter Auftrag erkennbar ist; keines davon steht in `BLEIBT`. */
export const INHALT_FELDER = ['payload', 'logs', 'cumulativeMeta', 'metaHistory'] as const

export const INHALT_ENTFERNT = 'Inhalt mit der Quelle gelöscht'
const KURZNAME = /^[\w.:-]{1,80}$/

const objekt = (wert: unknown): Doc => (wert !== null && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Doc) : {})
const liste = (wert: unknown): Doc[] => (Array.isArray(wert) ? wert.map(objekt) : [])
const nur = (doc: Doc, felder: readonly string[]): Doc => Object.fromEntries(felder.filter((f) => f in doc).map((f) => [f, doc[f]]))

function fehler(wert: unknown): Doc {
  const { code } = objekt(wert)
  return { ...(typeof code === 'string' && KURZNAME.test(code) ? { code } : {}), message: INHALT_ENTFERNT }
}

/** Zahlen und Schalter der Schrittdetails (z. B. `skipped`) sagen, was geschah; Texte fallen weg. */
function schritt(s: Doc): Doc {
  const aus = nur(s, ['name', 'status', 'startedAt', 'endedAt', 'durationMs'])
  const details = Object.entries(objekt(s.details)).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')
  if (details.length > 0) aus.details = Object.fromEntries(details)
  if (s.error !== undefined && s.error !== null) aus.error = fehler(s.error)
  return aus
}

/** Ereignisnamen sind Kennungen; im alten Log-Weg konnte dort ein ganzer Meldungstext stehen. */
function ereignis(e: Doc): Doc {
  const aus = nur(e, ['eventId', 'ts', 'spanId', 'name', 'level'])
  return typeof aus.name === 'string' && KURZNAME.test(aus.name) ? aus : { ...aus, name: 'log' }
}

export function ohneInhalt(job: Doc): Doc {
  const aus = Object.fromEntries(Object.entries(job).filter(([feld]) => BLEIBT.has(feld)))
  if (aus.steps !== undefined) aus.steps = liste(aus.steps).map(schritt)
  if (aus.error !== undefined && aus.error !== null) aus.error = fehler(aus.error)
  if (aus.trace !== undefined) {
    const trace = objekt(aus.trace)
    aus.trace = {
      ...nur(trace, ['currentSpanId']),
      ...('spans' in trace ? { spans: liste(trace.spans).map((s) => nur(s, ['spanId', 'parentSpanId', 'name', 'phase', 'status', 'startedAt', 'endedAt'])) } : {}),
      ...('events' in trace ? { events: liste(trace.events).map(ereignis) } : {}),
    }
  }
  return aus
}

/** Wartet oder laeuft: Solche Auftraege werden nicht angefasst. */
export const istAktiv = (status: unknown): boolean => status === 'queued' || status === 'running'

export type InhaltErgebnis = 'entfernt' | 'nichts-da' | 'aktiv'

/** Entscheidung fuer einen gelesenen Auftrag; `neu` nur bei `entfernt`. */
export function planeInhaltEntfernen(job: Doc): { ergebnis: 'nichts-da' | 'aktiv' } | { ergebnis: 'entfernt'; neu: Doc } {
  if (istAktiv(job.status)) return { ergebnis: 'aktiv' }
  const neu = ohneInhalt(job)
  return isDeepStrictEqual(neu, job) ? { ergebnis: 'nichts-da' } : { ergebnis: 'entfernt', neu }
}
