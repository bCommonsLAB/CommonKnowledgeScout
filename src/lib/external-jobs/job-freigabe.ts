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
