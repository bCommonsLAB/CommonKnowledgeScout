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
 */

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
    const wert = k[feld]
    if (wert === undefined || wert === null || wert === '') continue
    if (!KENNUNG.test(wert)) {
      console.warn(`[secretary/korrelation] ${name} nicht gesendet: Wert ist keine gültige Kennung`)
      continue
    }
    headers[name] = wert
  }
  return headers
}
