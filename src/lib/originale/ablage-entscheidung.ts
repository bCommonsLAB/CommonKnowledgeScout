/**
 * Die EINE Entscheidung, was zu einer Datei in den Web-Speicher (Medienablage)
 * darf (Konzept v6 §2, Welle Q2). Jede Upload-Stelle fragt hier; der Riegel-Test
 * `tests/unit/originale/upload-stellen.test.ts` schlaegt an, wenn eine neue
 * Stelle dazukommt, ohne hier zu fragen.
 *
 * Regeln:
 * - Das ORIGINAL (PDF, Audio, Video, Bild als Quelle, Anhaenge) kommt nur bei
 *   `original_display: copy` UND `original_storage: keep` UND Freigabe
 *   `oeffentlich` in den Web-Speicher. Bei `process_only` gibt es keine Kopie,
 *   auch wenn `copy` gewuenscht ist (Befund, kein Ausweichen).
 * - SEITENBILDER (abgeleitet) nur bei `keep` und `oeffentlich` (O-Q2).
 * - Das COVER folgt allein der Freigabe (O-Q2: Cover behalten).
 *
 * Ohne Einstellungen (`keep`, `copy`) ist jede Antwort dieselbe wie
 * `darfInMedienablage(freigabe)` — das Verhalten vor Q2.
 */

import { darfInMedienablage, type Freigabe } from '@/lib/freigabe/freigabe'
import type { OriginalEinstellungen } from './originale'

export interface AblageFrage {
  freigabe: Freigabe
  einstellungen: OriginalEinstellungen
}

/** Darf das Original (oder ein Anhang als Original) in den Web-Speicher? */
export function darfOriginalInWebSpeicher(frage: AblageFrage): boolean {
  return darfInMedienablage(frage.freigabe)
    && frage.einstellungen.display.wert === 'copy'
    && frage.einstellungen.storage.wert === 'keep'
}

/** Duerfen Seitenbilder (aus dem Original abgeleitet) in den Web-Speicher? */
export function darfSeitenbilderInWebSpeicher(frage: AblageFrage): boolean {
  return darfInMedienablage(frage.freigabe) && frage.einstellungen.storage.wert === 'keep'
}

/** Darf das Cover in den Web-Speicher? Nur die Freigabe zaehlt (O-Q2). */
export function darfCoverInWebSpeicher(frage: Pick<AblageFrage, 'freigabe'>): boolean {
  return darfInMedienablage(frage.freigabe)
}

/** `process_only` + `copy`: es gibt keine Kopie, also keinen Link (gilt auch fuer die Library-Vorgabe). */
export function widerspruchBefund(einstellungen: OriginalEinstellungen): string | null {
  return einstellungen.display.wert === 'copy' && einstellungen.storage.wert === 'process_only'
    ? 'original_display ist "copy", original_storage aber "process_only": Es gibt keine Kopie, also auch keinen Link. Einen der beiden Werte aendern.'
    : null
}

/**
 * Logische Folgen, laut statt still (Konzept v6 §2). Jeder Befund ist ein Satz
 * in einfacher Sprache; leer = nichts zu melden.
 */
export function originalBefunde(args: {
  einstellungen: OriginalEinstellungen
  /** `original_url` des Traegers, falls bekannt. */
  originalUrl: string | null
}): string[] {
  const { display } = args.einstellungen
  const befunde: string[] = []
  const widerspruch = widerspruchBefund(args.einstellungen)
  if (widerspruch) befunde.push(widerspruch)
  if (display.wert === 'link' && !args.originalUrl) {
    befunde.push('original_display ist "link", die Datei hat aber kein original_url: Es erscheint kein Link zum Original.')
  }
  return befunde
}

/** Adresse fuer den Link zum Original — nur bei `link` und bekannter Adresse. */
export function linkZumOriginal(args: { einstellungen: OriginalEinstellungen; originalUrl: string | null }): string | null {
  return args.einstellungen.display.wert === 'link' && args.originalUrl ? args.originalUrl : null
}

/**
 * O-Q12 (Owner 20.12.2026): Die Tonspur geht heute noch als Datei in den Ordner,
 * auch bei `process_only` — das Ablegen ueber die Adresse ist eine eigene Welle.
 * Bis dahin sagt `webseite_erschliessen` es laut.
 */
export const HINWEIS_TONSPUR_ABGELEGT =
  'Tonspur wird noch abgelegt: original_storage ist "process_only", die Tonspur liegt aber als Datei im Ordner. Das Transkribieren ueber die Adresse ohne Ablage folgt in einer eigenen Welle.'

export function tonspurHinweis(args: { einstellungen: OriginalEinstellungen; tonspurAbgelegt: boolean }): string | undefined {
  return args.tonspurAbgelegt && args.einstellungen.storage.wert === 'process_only' ? HINWEIS_TONSPUR_ABGELEGT : undefined
}
