/**
 * @fileoverview Korrelations-Header fuer Aufrufe an den Secretary (10.11.2026,
 * erweitert in Welle K1 am 29.11.2026).
 *
 * Der Secretary speichert diese Kennungen am Eintrag in `request_metrics`
 * (`correlation.library_id`, `.job_id`, `.source_item_id`, `.query_id`, …).
 * Damit lassen sich eine Frage im Query-Log bzw. ein Job der Erschliessung und
 * ihre Kosten im Secretary verbinden. EINE Funktion fuer alle Aufrufwege —
 * Fragen, Einbettung, Extraktion, Transformation, Uebersetzung, Bildanalyse,
 * Web-Quellen.
 *
 * Nur Kennungen, nie Inhalt: Der Secretary nimmt 1–128 Zeichen aus
 * `A-Za-z0-9._:-` an und verwirft alles andere. Was hier nicht passt, wird
 * nicht gesendet und mit dem Header-NAMEN gemeldet (ohne Wert).
 *
 * Ausnahme ist die Kennung der Quelldatei (Welle K4): Speicher-Ids sind oft
 * das Base64 eines Pfads, enthalten `/`, `+`, `=` oder sind laenger. Sie wird
 * kopfzeilentauglich kodiert statt weggelassen (`kodiereQuellKennung`); der
 * Secretary nimmt dafuer bis 512 Zeichen an (`utils/correlation.py`).
 */

import { createHash } from 'node:crypto'

export interface SecretaryKorrelation {
  queryId?: string | null
  libraryId?: string | null
  chatId?: string | null
  /** External-Job von KnowledgeScout (nicht die Job-Kennung des Secretary). */
  jobId?: string | null
  /** Kennung der Quelldatei im Speicher der Library. */
  sourceItemId?: string | null
  /** Worker, der den Job gestartet hat (vom Worker an `/start` gereicht). */
  workerId?: string | null
  /** Kennung des Worker→Start-Aufrufs. */
  startRequestId?: string | null
  /** App-/Worker-Pool (`JOBS_WORKER_POOL_ID`); nur fuer die Protokolle des Secretary. */
  workerPoolId?: string | null
}

const KENNUNG = /^[A-Za-z0-9._:-]{1,128}$/
/** Hoechstlaenge von `X-Source-Item-Id` beim Secretary (SOURCE_ITEM_ID_MAX_LENGTH). */
const QUELL_KENNUNG_MAX = 512
const B64U = 'b64u:'
const SHA = 'sha256:'

/**
 * Kennung der Quelldatei in kopfzeilentauglicher Form.
 *
 * - passt sie schon (`A-Za-z0-9._:-`, bis 128 Zeichen): unveraendert;
 * - sonst `b64u:<base64url ohne Fuellzeichen>` — umkehrbar (`dekodiereQuellKennung`);
 * - waere auch das laenger als 512 Zeichen: `sha256:<hex>` — nicht umkehrbar,
 *   aber je Datei stabil; KnowledgeScout kennt die Datei ueber den Job.
 */
export function kodiereQuellKennung(id: string): string {
  // Eine Id, die selbst mit einem der Praefixe beginnt, wird immer kodiert —
  // sonst liesse sie sich beim Dekodieren nicht von einer kodierten unterscheiden.
  if (KENNUNG.test(id) && !id.startsWith(B64U) && !id.startsWith(SHA)) return id
  const kodiert = B64U + Buffer.from(id, 'utf8').toString('base64url')
  if (kodiert.length <= QUELL_KENNUNG_MAX) return kodiert
  return SHA + createHash('sha256').update(id, 'utf8').digest('hex')
}

/**
 * Umkehrung von `kodiereQuellKennung`.
 *
 * @returns die urspruengliche Id; bei `sha256:` die Kennung selbst mit
 *   `umkehrbar: false` — der Hash laesst sich nicht zuruecklesen.
 */
export function dekodiereQuellKennung(kennung: string): { id: string; umkehrbar: boolean } {
  if (kennung.startsWith(B64U)) return { id: Buffer.from(kennung.slice(B64U.length), 'base64url').toString('utf8'), umkehrbar: true }
  if (kennung.startsWith(SHA)) return { id: kennung, umkehrbar: false }
  return { id: kennung, umkehrbar: true }
}

const HEADER: ReadonlyArray<[keyof SecretaryKorrelation, string]> = [
  ['queryId', 'X-Query-Id'],
  ['libraryId', 'X-Library-Id'],
  ['chatId', 'X-Chat-Id'],
  ['jobId', 'X-Job-Id'],
  ['sourceItemId', 'X-Source-Item-Id'],
  ['workerId', 'X-Worker-Id'],
  ['startRequestId', 'X-Start-Request-Id'],
  ['workerPoolId', 'X-Worker-Pool-Id'],
]

export function korrelationsHeader(k: SecretaryKorrelation | undefined): Record<string, string> {
  const headers: Record<string, string> = {}
  if (!k) return headers
  for (const [feld, name] of HEADER) {
    const roh = k[feld]
    if (roh === undefined || roh === null || roh === '') continue
    const wert = feld === 'sourceItemId' ? kodiereQuellKennung(roh) : roh
    // Die kodierte Quell-Kennung darf laenger sein; ihr Zeichenvorrat ist derselbe.
    if (feld === 'sourceItemId' ? wert.length > QUELL_KENNUNG_MAX : !KENNUNG.test(wert)) {
      console.warn(`[secretary/korrelation] ${name} nicht gesendet: Wert ist keine gültige Kennung`)
      continue
    }
    headers[name] = wert
  }
  return headers
}
