/**
 * @fileoverview Start-Route, Volltext-Zweig: das Original ueber seine Adresse
 * in den Arbeitsspeicher laden statt die Quelldatei aus dem Speicher (Welle Q1).
 *
 * @description
 * Der Weg wird im Trace ausdruecklich benannt (`original_ueber_adresse`):
 * KnowledgeScout holt die Datei mit `sichererAbruf` (Schutz gegen interne
 * Adressen), drosselt je Host, wiederholt voruebergehende Fehler, schickt das
 * Original wie heute an Mistral OCR und verwirft es. Im Ordner und im
 * Web-Speicher landet nichts. Begruendung: `POST /api/pdf/process-url` des
 * Secretary kennt kein Mistral OCR (Befund Q1, Konzept v6 §15).
 *
 * Scheitert der Abruf, endet der Job hier mit Grund — am Job (`error.code`
 * `original_<grund>`) UND an der Datei (`fulltext_status: failed`,
 * `fulltext_error`). Q1 nimmt nur PDF; jeder andere Typ ist `typ_unpassend`.
 *
 * @module volltext
 */

import type { ExternalJob } from '@/types/external-job'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { StorageProvider } from '@/lib/storage/types'
import { clearWatchdog } from '@/lib/external-jobs-watchdog'
import { FileLogger } from '@/lib/debug/logger'
import { ladeOriginal, type OriginalAbruf } from './original-abruf'
import { HostDrossel, abrufMitWiederholung, hostVon } from './host-drossel'
import { vermerkeVolltextFehlschlag } from './volltext-abschluss'
import type { EreignisEingabe } from '@/lib/repositories/external-jobs-ablaeufe'

/** Eine Drossel je Server-Prozess: Jobs desselben Hosts teilen sie (Abruf-Praxis 19.12.). */
declare const global: typeof globalThis & { __volltextDrossel?: HostDrossel }
function gemeinsameDrossel(): HostDrossel {
  if (!global.__volltextDrossel) global.__volltextDrossel = new HostDrossel()
  return global.__volltextDrossel
}

/** Q1: nur PDF (Mistral OCR). */
const ERLAUBT_IN_Q1 = 'application/pdf'

export type OriginalFuerJob =
  /**
   * `ereignis` schreibt die Start-Route ERST nach `initializeTrace`: das setzt
   * `trace.events` zurueck und haette ein frueher geschriebenes Ereignis
   * geloescht (Befund Abnahme Q1-Sichtbarkeit, 20.12.2026).
   */
  | { ok: true; blob: Blob; mimeType: string; dateiname: string; ereignis: EreignisEingabe }
  | { ok: false; code: string; meldung: string }

/** Laedt das Original eines Volltext-Jobs; ein Fehlschlag ist am Job und an der Datei vermerkt. */
export async function ladeOriginalFuerJob(args: {
  jobId: string
  job: ExternalJob
  url: string
  repo: ExternalJobsRepository
  provider: StorageProvider
  /** Nur fuer Tests: Abruf ersetzen (lokaler Server ohne Netz). */
  abruf?: (url: string) => Promise<OriginalAbruf>
}): Promise<OriginalFuerJob> {
  const { jobId, job, url, repo, provider } = args
  const ergebnis = await abrufMitWiederholung(url, args.abruf ?? ((u) => ladeOriginal(u)), gemeinsameDrossel())
  const host = hostVon(url)

  let grund: string | null = null
  let meldung = ''
  if (!ergebnis.ok) {
    grund = ergebnis.grund
    meldung = ergebnis.meldung
  } else if (ergebnis.mimeType !== ERLAUBT_IN_Q1) {
    grund = 'typ_unpassend'
    meldung = `Original ist ${ergebnis.mimeType} — Volltext ueber die Adresse kann bisher nur PDF`
  }

  if (grund !== null) {
    const code = `original_${grund}`
    FileLogger.warn('volltext', 'Original ueber die Adresse nicht geladen', { jobId, host, grund, meldung, versuche: ergebnis.versuche })
    clearWatchdog(jobId)
    try {
      await repo.updateStep(jobId, 'extract_pdf', { status: 'failed', endedAt: new Date(), error: { message: meldung } })
    } catch (fehler) {
      // Der Job wird unten trotzdem auf failed gesetzt; der Schritt bleibt dann offen — sichtbar im Log.
      FileLogger.warn('volltext', 'Schritt extract_pdf nicht als failed vermerkt', { jobId, fehler: fehler instanceof Error ? fehler.message : String(fehler) })
    }
    await repo.traceAddEvent(jobId, {
      spanId: 'preprocess', name: 'original_ueber_adresse_gescheitert', level: 'error', message: meldung,
      attributes: { host, grund, versuche: ergebnis.versuche, ...(!ergebnis.ok && ergebnis.status !== undefined ? { status: ergebnis.status } : {}) },
    })
    await repo.setStatus(jobId, 'failed', { error: { code, message: meldung, details: { url, grund, versuche: ergebnis.versuche } } })
    await vermerkeVolltextFehlschlag({ job, provider, grund: `${grund}: ${meldung}` })
    return { ok: false, code, meldung }
  }

  // Hier ist der Abruf gelungen und PDF (der Zweig oben hat alles andere beendet).
  const geladen = ergebnis as Extract<typeof ergebnis, { ok: true }>
  return {
    ok: true,
    blob: new Blob([new Uint8Array(geladen.buffer)], { type: geladen.mimeType }),
    mimeType: geladen.mimeType,
    dateiname: geladen.dateiname,
    ereignis: {
      spanId: 'preprocess', name: 'original_ueber_adresse',
      message: 'Original ueber die Adresse in den Arbeitsspeicher geladen; es wird nicht abgelegt (weder Ordner noch Web-Speicher)',
      attributes: {
        host, bytes: geladen.bytes, sha256: geladen.sha256, mimeType: geladen.mimeType,
        dateiname: geladen.dateiname, versuche: geladen.versuche, endHost: hostVon(geladen.endAdresse),
      },
    },
  }
}
