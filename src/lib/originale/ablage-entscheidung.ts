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

/**
 * Logische Folgen, laut statt still (Konzept v6 §2). Jeder Befund ist ein Satz
 * in einfacher Sprache; leer = nichts zu melden.
 */
export function originalBefunde(args: {
  einstellungen: OriginalEinstellungen
  /** `original_url` des Traegers, falls bekannt. */
  originalUrl: string | null
}): string[] {
  const { storage, display } = args.einstellungen
  const befunde: string[] = []
  if (display.wert === 'copy' && storage.wert === 'process_only') {
    befunde.push(
      'original_display ist "copy", original_storage aber "process_only": Es gibt keine Kopie, also auch keinen Link. Einen der beiden Werte aendern.',
    )
  }
  if (display.wert === 'link' && !args.originalUrl) {
    befunde.push('original_display ist "link", die Datei hat aber kein original_url: Es erscheint kein Link zum Original.')
  }
  return befunde
}

/** Adresse fuer den Link zum Original — nur bei `link` und bekannter Adresse. */
export function linkZumOriginal(args: { einstellungen: OriginalEinstellungen; originalUrl: string | null }): string | null {
  return args.einstellungen.display.wert === 'link' && args.originalUrl ? args.originalUrl : null
}
