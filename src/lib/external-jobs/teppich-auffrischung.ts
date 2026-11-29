/**
 * @fileoverview Nachbarn und Teppich von selbst auffrischen, wenn sich der Index aendert
 * (Owner 29.11.2026).
 *
 * @description
 * Kommt ein Dokument in den Index (Ingest, `dokument_publizieren`) oder geht eines hinaus
 * (Depublizieren, Loeschen), stimmen die gespeicherten Aehnlichkeits-Nachbarn nicht mehr: das
 * neue Dokument hat keine, und es fehlt in den Listen der anderen. Die Auffrischung rechnet
 * deshalb den GANZEN Bestand neu (`doc-similarity`), nicht nur das eine Dokument — und haengt
 * danach den Teppich an (`doc-teppich`).
 *
 * Ein Stapel von hundert Dokumenten loest nicht hundert Laeufe aus:
 * - Wartet schon ein Lauf, nimmt er alles mit, was bis zu seinem Start hereinkommt.
 * - Laeuft schon einer, wird EIN Nachlauf vorgemerkt (`parameters.erneut`); er startet, wenn
 *   der laufende fertig ist.
 * - Sonst wird ein Lauf eingereiht.
 *
 * Nur fuer Libraries mit eingeschaltetem Teppich (`publicPublishing.carpetEnabled`): der Lauf
 * kostet eine Vector-Suche je Dokument, das zahlt keine Library, die den Teppich nicht zeigt.
 * Die Graph-Ansicht der Galerie rechnet ihre Nachbarn dort weiter auf Knopfdruck.
 *
 * @usedIn src/lib/chat/ingestion-service.ts, src/lib/mcp/tools-website-publizieren.ts,
 *   src/lib/mcp/tools-index.ts, src/app/api/chat/[libraryId]/docs/delete/route.ts,
 *   src/lib/external-jobs/phase-doc-similarity.ts
 */

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { FileLogger } from '@/lib/debug/logger'
import type { ExternalJob } from '@/types/external-job'
import type { Library } from '@/types/library'
import { enqueueDocSimilarityJob } from './enqueue-doc-similarity'
import { enqueueDocTeppichJob } from './enqueue-doc-teppich'

/** Was die Anforderung bewirkt hat. `aus`: die Library zeigt keinen Teppich. */
export type AuffrischungErgebnis = 'eingereiht' | 'wartet_schon' | 'nachlauf_vorgemerkt' | 'aus'

/** Was nach einem fertigen Nachbar-Lauf folgt. */
export type AuffrischungFolge = 'nachlauf' | 'teppich' | 'nichts'

type Schritt = { art: 'einreihen' } | { art: 'warten'; jobId: string } | { art: 'vormerken'; jobId: string }

/** Entscheidet aus den aktiven Nachbar-Laeufen der Library, was zu tun ist. Reine Funktion. */
export function entscheideAuffrischung(aktive: ReadonlyArray<Pick<ExternalJob, 'jobId' | 'status'>>): Schritt {
  const wartend = aktive.find((j) => j.status === 'queued')
  if (wartend) return { art: 'warten', jobId: wartend.jobId }
  const laufend = aktive.find((j) => j.status === 'running')
  if (laufend) return { art: 'vormerken', jobId: laufend.jobId }
  return { art: 'einreihen' }
}

/** Was nach dem Lauf folgt: ein vorgemerkter Nachlauf geht vor, der Teppich kommt nach dem letzten Lauf. */
export function entscheideFolge(parameters: Record<string, unknown> | undefined): AuffrischungFolge {
  if (parameters?.erneut === true) return 'nachlauf'
  if (parameters?.danachTeppich === true) return 'teppich'
  return 'nichts'
}

async function workerAnstossen(anlass: string): Promise<void> {
  try {
    const { ExternalJobsWorker } = await import('@/lib/external-jobs-worker')
    await ExternalJobsWorker.tickNow()
  } catch (e) {
    // Der Auftrag bleibt queued; der Worker holt ihn mit dem naechsten Takt.
    FileLogger.warn('teppich-auffrischung', 'tickNow fehlgeschlagen (Auftrag bleibt queued)', { anlass, error: e instanceof Error ? e.message : String(e) })
  }
}

export interface AuffrischungAnforderung {
  library: Library
  libraryId: string
  userEmail: string
  /** Wofuer: steht im Log (z. B. `ingest`, `depublizieren`, `loeschen`). */
  anlass: string
}

/** Fordert die Auffrischung an; wirft, wenn die Auftragsverwaltung nicht erreichbar ist. */
export async function fordereTeppichAuffrischung(a: AuffrischungAnforderung): Promise<AuffrischungErgebnis> {
  if (a.library.config?.publicPublishing?.carpetEnabled !== true) return 'aus'
  const repo = new ExternalJobsRepository()
  const schritt = entscheideAuffrischung(await repo.findeAktive(a.libraryId, 'doc-similarity'))
  if (schritt.art === 'warten') {
    // Auch ein von Hand eingereihter Lauf zieht jetzt den Teppich nach.
    await repo.mergeParameters(schritt.jobId, { danachTeppich: true })
    return 'wartet_schon'
  }
  if (schritt.art === 'vormerken') {
    await repo.mergeParameters(schritt.jobId, { erneut: true })
    return 'nachlauf_vorgemerkt'
  }
  const { jobId } = await enqueueDocSimilarityJob({ libraryId: a.libraryId, userEmail: a.userEmail, danachTeppich: true })
  FileLogger.info('teppich-auffrischung', 'Nachbarn und Teppich eingereiht', { libraryId: a.libraryId, jobId, anlass: a.anlass })
  await workerAnstossen(a.anlass)
  return 'eingereiht'
}

/**
 * Wie `fordereTeppichAuffrischung`, aber fuer Stellen, deren eigentliche Arbeit (Ingest, Loeschen)
 * schon getan ist: Ein Fehler hier nimmt sie nicht zurueck. Er steht als Fehler im Log, und der
 * Rueckgabewert `fehler` sagt es dem Aufrufer.
 */
export async function fordereTeppichAuffrischungNachArbeit(a: AuffrischungAnforderung): Promise<AuffrischungErgebnis | 'fehler'> {
  try {
    return await fordereTeppichAuffrischung(a)
  } catch (e) {
    FileLogger.error('teppich-auffrischung', 'Auffrischung nicht angefordert — Nachbarn und Teppich von Hand berechnen', {
      libraryId: a.libraryId, anlass: a.anlass, error: e instanceof Error ? e.message : String(e),
    })
    return 'fehler'
  }
}

/** Nach einem fertigen Nachbar-Lauf: vorgemerkten Nachlauf oder den Teppich einreihen. */
export async function setzeAuffrischungFort(job: Pick<ExternalJob, 'jobId' | 'libraryId' | 'userEmail'>): Promise<AuffrischungFolge> {
  const repo = new ExternalJobsRepository()
  // Frisch lesen: `erneut` kann waehrend des Laufs dazugekommen sein.
  const stand = await repo.get(job.jobId)
  const folge = entscheideFolge(stand?.parameters)
  if (folge === 'nichts') return folge
  if (folge === 'nachlauf') await enqueueDocSimilarityJob({ libraryId: job.libraryId, userEmail: job.userEmail, danachTeppich: true })
  else await enqueueDocTeppichJob({ libraryId: job.libraryId, userEmail: job.userEmail })
  await workerAnstossen(folge)
  return folge
}
