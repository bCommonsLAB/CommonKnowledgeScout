/**
 * @fileoverview Wartungs-Zugriffe auf `external_jobs`: verwaiste Jobs, Neustart.
 *
 * @description
 * Fassade der Domaene P4 (`library-lebenszyklus.plan.md` §11.8): MongoDB oder
 * PostgreSQL/PGlite nach `KS_DB_MODE`, Schnittstelle `JobWartungSpeicher` in
 * `external-jobs-speicher.ts`. Die Entscheidung, WAS mit einem verwaisten Job
 * geschieht, bleibt in `external-jobs/verwaiste-jobs.ts`.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getJobsWorkerPoolId } from '@/lib/env'
import type { InhaltErgebnis } from './external-jobs-inhalt'
import type { AuftragZurQuelle, JobWartungSpeicher, QuelleMitInhalt, VerwaistKandidat, VerwaistSchluessel } from './external-jobs-speicher'
import { mongoJobWartung } from './external-jobs-wartung-mongo'
import { sqlJobWartung } from './external-jobs-wartung-sql'

export type { AuftragZurQuelle, VerwaistKandidat, VerwaistSchluessel } from './external-jobs-speicher'

function wartung(): Promise<JobWartungSpeicher> {
  return waehleUmsetzung({ mongodb: mongoJobWartung, postgres: sqlJobWartung })
}

/**
 * Laufende Jobs dieses Pools mit fremder `workerId`, geclaimt vor `cutoff`
 * (höchstens 50 je Lauf).
 */
export async function findeVerwaisteKandidaten(eigeneWorkerId: string, cutoff: Date): Promise<VerwaistKandidat[]> {
  return (await wartung()).verwaisteKandidaten(eigeneWorkerId, cutoff, getJobsWorkerPoolId())
}

/** Zurück auf `queued`, Zähler +1, Sperren gelöscht; true, wenn genau dieser Job getroffen wurde. */
export async function reiheVerwaistenJobNeuEin(s: VerwaistSchluessel, jetzt: Date): Promise<boolean> {
  return (await wartung()).neuEinreihen(s, jetzt)
}

/** Auf `failed` mit Fehler; true, wenn genau dieser Job getroffen wurde. */
export async function gibVerwaistenJobAuf(
  s: VerwaistSchluessel,
  jetzt: Date,
  error: { code: string; message: string; details: Record<string, unknown> },
): Promise<boolean> {
  return (await wartung()).aufgeben(s, jetzt, error)
}

/** Löscht die `processId` eines fehlgeschlagenen Jobs, damit neue Callbacks angenommen werden. */
export async function loescheProcessIdFuerNeustart(jobId: string): Promise<void> {
  await (await wartung()).processIdLoeschen(jobId, new Date())
}

/** Auftraege zu Quellen in der Datenbank dieser Instanz (alle Personen und Pools). */
export async function findeAuftraegeZuQuellen(libraryId: string, sourceIds: string[]): Promise<AuftragZurQuelle[]> {
  if (!libraryId) throw new Error('findeAuftraegeZuQuellen: libraryId fehlt')
  return sourceIds.length === 0 ? [] : (await wartung()).zuQuellen(libraryId, sourceIds)
}

/** Quellen, deren Text noch in beendeten Auftraegen dieser Instanz steht (Liste „Reste geloeschter Dateien“). */
export async function findeQuellenMitAuftragsInhalt(libraryId: string): Promise<QuelleMitInhalt[]> {
  if (!libraryId) throw new Error('findeQuellenMitAuftragsInhalt: libraryId fehlt')
  return (await wartung()).quellenMitInhalt(libraryId)
}

/** Nur fuer bewusstes Loeschen (`src/lib/quelle-loeschen/`): Der Auftrag bleibt, seine Inhalte gehen. */
export async function entferneAuftragsInhalt(jobId: string): Promise<InhaltErgebnis> {
  return (await wartung()).inhaltEntfernen(jobId)
}
