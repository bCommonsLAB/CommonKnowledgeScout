/**
 * @fileoverview Korrelation eines External-Jobs fuer Aufrufe an den Secretary
 * (Welle K1, 29.11.2026).
 *
 * Jeder Aufruf der Erschliessung traegt Library, Job und Quelldatei, damit der
 * Secretary sie an seiner Metrik (`request_metrics.correlation`) ablegt und der
 * Verbrauch einer Library zuordenbar wird. Eine Stelle fuer alle Phasen.
 */

import type { ExternalJob } from '@/types/external-job'
import { korrelationsHeader, type SecretaryKorrelation } from '@/lib/secretary/korrelation'

/** Kopfzeilen der Anfrage an `/start`, aus denen Worker-Kennungen durchgereicht werden. */
interface KopfzeilenLeser {
  get(name: string): string | null
}

interface JobKorrelationOptionen {
  /** Abweichende Quelldatei (z. B. das uebersetzte Dokument statt der Job-Quelle). */
  sourceItemId?: string
  /** Kopfzeilen der Start-Anfrage: reicht `x-worker-id` und `x-start-request-id` durch. */
  startKopfzeilen?: KopfzeilenLeser
  /** App-/Worker-Pool, falls der Aufrufer ihn nennen will. */
  workerPoolId?: string
}

/** Kennungen eines Jobs; fehlt die Quelldatei am Job, bleibt das Feld leer. */
export function jobKorrelation(job: ExternalJob, optionen?: JobKorrelationOptionen): SecretaryKorrelation {
  return {
    libraryId: job.libraryId,
    jobId: job.jobId,
    sourceItemId: optionen?.sourceItemId ?? job.correlation?.source?.itemId,
    workerId: optionen?.startKopfzeilen?.get('x-worker-id'),
    startRequestId: optionen?.startKopfzeilen?.get('x-start-request-id'),
    workerPoolId: optionen?.workerPoolId,
  }
}

/** Dasselbe als fertige Kopfzeilen (`X-Library-Id`, `X-Job-Id`, `X-Source-Item-Id`, …). */
export function jobKorrelationsHeader(job: ExternalJob, optionen?: JobKorrelationOptionen): Record<string, string> {
  return korrelationsHeader(jobKorrelation(job, optionen))
}
