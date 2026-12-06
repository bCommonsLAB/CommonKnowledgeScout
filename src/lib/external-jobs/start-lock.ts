/**
 * @fileoverview Start-Sperre der `/start`-Route — ein Job laeuft nur einmal.
 *
 * @description
 * Befund 11.10.2026 (lokal und Prod): Der Worker brach sein Warten auf die
 * synchron arbeitende Start-Route ab, reihte den Job neu ein und startete ihn
 * parallel ein zweites Mal — doppelte LLM-Kosten, Artefakt doppelt geschrieben,
 * Endstatus „failed" trotz fertigem Ergebnis. Die Route erkannte den zweiten
 * Start zwar (`checkJobStartability`), loggte ihn aber nur.
 *
 * Die Sperre ist ein Feld am Job-Dokument, atomar gesetzt. Frei ist sie, wenn
 * sie fehlt — oder der Job `failed` ist, denn fehlgeschlagene Jobs duerfen
 * neu gestartet werden (Werkbank „Erneut starten"). Sie wird nicht geloest:
 * Ein beendeter Job wird nicht noch einmal gestartet; dafuer legt die
 * Pipeline einen neuen Job an.
 *
 * Gesetzt wird sie im Repository (`ExternalJobsRepository.acquireStartLock`):
 * in MongoDB ueber `startLockFreiFilter` (`repositories/external-jobs-mongo-sammlung.ts`),
 * in SQL in einem einzigen UPDATE mit derselben Bedingung.
 *
 * @module external-jobs
 */

export interface StartLock {
  startRequestId: string | null
  workerId: string | null
  pid: number
  at: Date
}

export function neueStartLock(args: { startRequestId: string | null; workerId: string | null; pid: number }): StartLock {
  return { ...args, at: new Date() }
}
