/**
 * @fileoverview Freigabe als Auftrags-Parameter fuer die Job-Bauer der Bruecke (E16, Welle F2).
 *
 * @description
 * Die Bruecke entscheidet die Freigabe je Quelle vor dem Anlegen des Auftrags
 * (`freigabeDerQuelle`, dieselbe Regel wie `/api/pipeline/process`) und gibt
 * sie als `parameters.freigabe` mit. Fehlt sie, entscheidet die Start-Route
 * (`freigabe-am-auftrag.ts`), bzw. bei Text-Auftraegen ohne Start der Writer.
 *
 * @module external-jobs
 */

import type { Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeAusAuftrag } from '@/lib/freigabe/freigabe-auftrag'
import { stampTwinCoreFrontmatter } from '@/lib/shadow-twin/twin-core-stamp'

/** Nur ein entschiedener Wert landet im Auftrag, nie ein Platzhalter. */
export function freigabeParameter(freigabe: Freigabe | undefined): { freigabe?: Freigabe } {
  return freigabe === undefined ? {} : { freigabe }
}

/**
 * Extract-Only im Dateisystem-Modus: Die Kopie im Twin-Ordner traegt denselben
 * Kern-Stempel samt Freigabe wie der Twin in der Datenbank (die Start-Route
 * hat sie am Auftrag sichergestellt) — sonst verloere die Datei ihren Wert,
 * wenn der Datenbank-Schritt danach scheitert. Ohne Wert am Auftrag bleibt der
 * Text unveraendert (Auftraege von vor F2).
 */
export function transkriptKopieMitFreigabe(text: string, args: {
  parameters: Record<string, unknown> | undefined | null
  targetLanguage: string
  sourceFileName: string
}): string {
  const freigabe = freigabeAusAuftrag(args.parameters)
  if (freigabe === undefined) return text
  return stampTwinCoreFrontmatter(text, {
    kind: 'transcript', targetLanguage: args.targetLanguage, sourceFileName: args.sourceFileName,
    generatedBy: 'knowledgescout/pipeline', freigabe,
  })
}

/**
 * E16/F3: Bei einer internen Datei laeuft der Secretary ohne Zwischenspeicher
 * (`correlation.options.useCache: false`), damit keine Kopie des Ergebnisses
 * im Secretary-Cache liegen bleibt. Gilt fuer alle Wege der Start-Route
 * (PDF, Office, Audio, Video, Bild), die `useCache` aus den Optionen lesen.
 * Liefert den Auftrag unveraendert, wenn er nicht intern ist; `abgeschaltet`
 * sagt, ob ein gewuenschter Cache ausgeschaltet wurde (fuer den Trace).
 * Das Loeschen nach dem Abholen ist Sache des Secretary (T1).
 */
export function ohneZwischenspeicherBeiIntern<J extends { parameters?: unknown; correlation: { options?: Record<string, unknown> } }>(
  job: J,
): { job: J; abgeschaltet: boolean } {
  if (freigabeAusAuftrag(job.parameters as Record<string, unknown> | undefined) !== 'intern') return { job, abgeschaltet: false }
  const options = job.correlation.options ?? {}
  return {
    job: { ...job, correlation: { ...job.correlation, options: { ...options, useCache: false } } },
    abgeschaltet: options.useCache !== false,
  }
}
