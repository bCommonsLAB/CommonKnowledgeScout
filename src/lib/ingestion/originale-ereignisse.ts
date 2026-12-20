/**
 * @fileoverview Ereignisse zu Ablage und Anzeige des Originals (Welle Q2-Sichtbarkeit).
 *
 * @description
 * Befund vor der Abnahme Q2 (20.12.2026): Der Ingest schrieb die Entscheidung
 * zum Original nur in den Log-Puffer (`bufferLog`), der nie in den Job kommt.
 * Ob ein PDF in den Web-Speicher ging, war ueber die Bruecke nicht zu sehen.
 *
 * Hier stehen die Attribute der Trace-Ereignisse, die `job_status` liest:
 *
 * - `originale_entscheidung`: geltende Einstellungen mit Herkunft, Freigabe,
 *   was in den Web-Speicher darf, Link zum Original, Befunde.
 * - `original_pdf`: hochgeladen ja/nein mit EINEM Grund je Lauf.
 * - `originale_anhaenge`: Anhaenge, die nicht hochgeladen wurden.
 *
 * Reine Funktionen; das Schreiben macht der Ingest (`emitIngestTraceEvent`).
 *
 * @module ingestion
 */

import type { OriginaleImIngest } from './originale-im-ingest'

/** Warum (nicht) hochgeladen — feste Liste, `job_status` erklaert jeden Wert. */
export const ORIGINAL_PDF_GRUENDE = [
  'hochgeladen',
  'bereits_vorhanden',
  'ablage_regel',
  'bestandsregel',
  'kein_speicher_zugang',
  'nicht_gefunden',
  'kein_pdf',
  'geraet',
  'kein_web_speicher',
  'fehler',
] as const

export type OriginalPdfGrund = (typeof ORIGINAL_PDF_GRUENDE)[number]

export interface OriginalPdfErgebnis {
  hochgeladen: boolean
  grund: OriginalPdfGrund
  /** Bei `ablage_regel`: welche Einstellung die Kopie verbietet. */
  warum?: string[]
  /** Adresse der Kopie, wenn hochgeladen oder schon vorhanden. */
  adresse?: string
  /** Fehlermeldung oder Erklaerung, wenn vorhanden. */
  meldung?: string
}

/** Welche Einstellungen die Kopie im Web-Speicher verbieten (leer, wenn sie erlaubt ist). */
export function warumKeineKopie(o: OriginaleImIngest): string[] {
  if (o.originalKopie) return []
  const warum: string[] = []
  if (o.freigabe !== 'oeffentlich') warum.push(`Freigabe ${o.freigabe}`)
  if (o.einstellungen.display.wert !== 'copy') warum.push(`original_display ${o.einstellungen.display.wert}`)
  if (o.einstellungen.storage.wert !== 'keep') warum.push(`original_storage ${o.einstellungen.storage.wert}`)
  return warum
}

/** Attribute von `originale_entscheidung` — einmal je Ingest. */
export function entscheidungAttribute(o: OriginaleImIngest): Record<string, unknown> {
  return {
    storage: o.einstellungen.storage.wert,
    storageHerkunft: o.einstellungen.storage.herkunft,
    display: o.einstellungen.display.wert,
    displayHerkunft: o.einstellungen.display.herkunft,
    freigabe: o.freigabe,
    kopieInWebSpeicher: o.originalKopie,
    seitenbilderInWebSpeicher: o.seitenbilder,
    linkZumOriginal: o.link,
    befunde: o.befunde,
  }
}

/** Ausgangslage vor dem Upload: nicht erlaubt (Regel oder Bestandsregel) oder kein Speicherzugang. */
export function pdfAusgangslage(args: {
  originale: OriginaleImIngest
  hochladen: boolean
  hinweis: string | null
  providerDa: boolean
}): OriginalPdfErgebnis | null {
  if (!args.hochladen) {
    return args.hinweis
      ? { hochgeladen: false, grund: 'bestandsregel', meldung: args.hinweis }
      : { hochgeladen: false, grund: 'ablage_regel', warum: warumKeineKopie(args.originale) }
  }
  if (!args.providerDa) return { hochgeladen: false, grund: 'kein_speicher_zugang' }
  return null
}

/** Attribute von `original_pdf`. */
export function pdfAttribute(e: OriginalPdfErgebnis): Record<string, unknown> {
  return {
    hochgeladen: e.hochgeladen,
    grund: e.grund,
    ...(e.warum ? { warum: e.warum } : {}),
    ...(e.adresse ? { adresse: e.adresse } : {}),
    ...(e.meldung ? { meldung: e.meldung } : {}),
  }
}
