/**
 * @fileoverview Bereich `originale` von `konfiguration_lesen`/`konfiguration_setzen` (Welle Q2).
 *
 * @description
 * Die Vorgaben der Library fuer Ablage und Anzeige des Originals
 * (`config.originalStorage`, `config.originalDisplay`, Stufe `einrichten`,
 * O-Q7). Lesen nennt den gespeicherten und den geltenden Wert samt Herkunft
 * (`library` oder `vorgabe`). Setzen prueft die Werte; `""` entfernt das Feld,
 * dann gilt die dokumentierte Vorgabe (`keep`, `copy`). Die Abweichung je Datei
 * geht ueber `dokument_felder_setzen` bzw. `datei_patchen` (`original_storage`,
 * `original_display`, Stufe `mitgestalten`).
 *
 * @module mcp
 */

import {
  leseOriginalDisplay,
  leseOriginalStorage,
  originalEinstellungen,
  ORIGINAL_DISPLAY_WERTE,
  ORIGINAL_STORAGE_WERTE,
} from '@/lib/originale/originale'

export interface OriginaleEingabe {
  /** `keep` | `process_only`; `""` entfernt das Feld (Vorgabe `keep`). */
  originalStorage?: string
  /** `link` | `copy` | `none`; `""` entfernt das Feld (Vorgabe `copy`). */
  originalDisplay?: string
}

interface OriginaleConfig {
  originalStorage?: unknown
  originalDisplay?: unknown
}

/** Sicht fuer `konfiguration_lesen`: gespeichert, geltend, Herkunft, erlaubte Werte. */
export function originaleSicht(config: OriginaleConfig | undefined) {
  const e = originalEinstellungen({ libraryConfig: config, frontmatter: [], wo: 'Library' })
  return {
    originalStorage: {
      gespeichert: config?.originalStorage ?? null, gilt: e.storage.wert, herkunft: e.storage.herkunft,
      erlaubt: ORIGINAL_STORAGE_WERTE,
    },
    originalDisplay: {
      gespeichert: config?.originalDisplay ?? null, gilt: e.display.wert, herkunft: e.display.herkunft,
      erlaubt: ORIGINAL_DISPLAY_WERTE,
    },
    hinweis: 'Je Datei abweichend ueber original_storage / original_display im Frontmatter (dokument_felder_setzen). '
      + 'Eine Kopie im Web-Speicher entsteht nur bei copy, keep und Freigabe oeffentlich.',
  }
}

/**
 * Neue Werte aus Eingabe; `geaendert` nennt nur echte Aenderungen.
 * `undefined` im Ergebnis heisst: Feld entfernen (Vorgabe gilt).
 */
export function wendeOriginaleAn(
  config: OriginaleConfig | undefined,
  eingabe: OriginaleEingabe,
): { originalStorage: string | undefined; originalDisplay: string | undefined; geaendert: string[] } {
  const geaendert: string[] = []
  let originalStorage = typeof config?.originalStorage === 'string' ? config.originalStorage : undefined
  let originalDisplay = typeof config?.originalDisplay === 'string' ? config.originalDisplay : undefined
  if (eingabe.originalStorage !== undefined) {
    const neu = eingabe.originalStorage === '' ? undefined : leseOriginalStorage(eingabe.originalStorage, 'originale.originalStorage')
    if (neu !== originalStorage) geaendert.push('originale.originalStorage')
    originalStorage = neu
  }
  if (eingabe.originalDisplay !== undefined) {
    const neu = eingabe.originalDisplay === '' ? undefined : leseOriginalDisplay(eingabe.originalDisplay, 'originale.originalDisplay')
    if (neu !== originalDisplay) geaendert.push('originale.originalDisplay')
    originalDisplay = neu
  }
  return { originalStorage, originalDisplay, geaendert }
}
