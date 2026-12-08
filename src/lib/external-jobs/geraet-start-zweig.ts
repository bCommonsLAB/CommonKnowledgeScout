/**
 * @fileoverview Zweig der Start-Route fuer Auftraege, die dieses Geraet ausfuehrt (Welle H4b).
 *
 * Fuehrt `geraetAuftragAusfuehren` aus und uebersetzt das Ergebnis in die
 * Antwort der Start-Route. Scheitert etwas (Ticket verweigert, Secretary
 * lehnt ab, Rueckruf scheitert), steht der Auftrag danach auf `failed` mit
 * Code `geraet_secretary_fehler` und dem Klartext; Ticket und Schluessel
 * kommen in keinem Text vor (`SecretaryGeraetFehler`, `WebInstanzFehler`).
 * Kein Wechsel auf den Weg dieser Instanz: Der wuerde die Datei an einen
 * Secretary schicken, den die Library nicht vorsieht.
 */
import 'server-only'
import { FileLogger } from '@/lib/debug/logger'
import { clearWatchdog } from '@/lib/external-jobs-watchdog'
import type { ExternalJobsRepository } from '@/lib/repositories/external-jobs-repository'
import { geraetAuftragAusfuehren, type GeraetAuftragEingaben } from './geraet-auftrag-ausfuehren'

export const GERAET_FEHLER_CODE = 'geraet_secretary_fehler'

type Eingaben = Omit<GeraetAuftragEingaben, 'repo'> & {
  repo: Pick<ExternalJobsRepository, 'setSecretaryTiming' | 'traceAddEvent' | 'updateStep' | 'setStatus'>
}

export async function geraetZweig(e: Eingaben): Promise<{ status: number; antwort: Record<string, unknown> }> {
  const jobId = e.job.jobId
  try {
    const ergebnis = await geraetAuftragAusfuehren(e)
    return { status: 200, antwort: { ok: true, jobId, kind: ergebnis.art === 'sofort' ? 'geraet_sofort' : 'geraet_auftrag', weg: ergebnis.weg } }
  } catch (fehler) {
    const message = fehler instanceof Error ? fehler.message : String(fehler)
    FileLogger.error('start-route', 'Auftrag auf dem Gerät gescheitert', { jobId, error: message })
    clearWatchdog(jobId)
    try {
      await e.repo.updateStep(jobId, e.extractStepName, { status: 'failed', endedAt: new Date(), error: { message } })
    } catch (schrittFehler) {
      FileLogger.warn('start-route', 'Schritt nach Gerätefehler nicht gesetzt', {
        jobId, error: schrittFehler instanceof Error ? schrittFehler.message : String(schrittFehler),
      })
    }
    await e.repo.setStatus(jobId, 'failed', { error: { code: GERAET_FEHLER_CODE, message } })
    return { status: 502, antwort: { error: message, code: GERAET_FEHLER_CODE } }
  }
}
