/**
 * @fileoverview Welche Library-Einstellungen gehoeren zum Begleiten (`einrichten`)
 * und welche zum Gastgeben (`owner`)? (Vorhaben 5, Welle BR6)
 *
 * Die Einstellungs-Route (`PATCH /api/libraries/[id]`) mischt beides. Der
 * Owner darf alles; die Prozessbegleitung nur Felder der Stufe `einrichten`.
 * Aendert ein Aufruf der Begleitung ein Owner-Feld, antwortet die Route 403
 * mit den Feldnamen — kein stilles Weglassen. Unveraenderte Owner-Felder im
 * Aufruf (Formulare schicken oft das ganze Objekt) sind kein Verstoss.
 *
 * `CONFIG_FELDER` ist ueber `satisfies Record<keyof StorageConfig, …>` an den
 * Typ gebunden: Ein neues Feld in `StorageConfig` bricht den Typcheck, bis es
 * hier eingeordnet ist. Ein Schluessel, den der Typ nicht kennt, gilt als
 * nicht eingeordnet und wird fuer die Begleitung abgelehnt.
 *
 * Einordnung nach `docs/concepts/rollen-im-dialog.md`: Begleiten = wie die
 * Library arbeitet (Facetten, Regeln, Chat, Vorlagenwahl, Verarbeitung,
 * Texte fuer Besucher); Gastgeben = Speicher, Zugaenge, Adresse, oeffentlich
 * schalten, Website, Mindest-Freigabe (Vorschlag, Owner-Pruefpunkt BR6).
 */

import { isDeepStrictEqual } from 'node:util'
import type { Library, StorageConfig } from '@/types/library'

export type FeldStufe = 'einrichten' | 'owner'

/** Objekt-Feld mit gemischter Einordnung: nur diese Unterfelder sind `einrichten`, alle anderen `owner`. */
interface Gemischt {
  einrichten: ReadonlySet<string>
}

export const CONFIG_FELDER = {
  // Begleiten: wie die Library arbeitet.
  chat: 'einrichten', // Facetten, Antwortregeln, Woerterbuch, Galerie-Einstellungen, Index-Modell
  translations: 'einrichten',
  captureWizards: 'einrichten',
  creation: 'einrichten',
  scanExcludeGlobs: 'einrichten',
  extractionKnownNames: 'einrichten',
  transcriptionLanguages: 'einrichten',
  ingestSourceAppendix: 'einrichten',
  autoApplyConfidenceThreshold: 'einrichten',
  analyzeDivaTextureInfo: 'einrichten',
  divaArchiveDefaults: 'einrichten',
  originalStorage: 'einrichten',
  originalDisplay: 'einrichten',
  agentView: 'einrichten',
  shadowTwin: 'owner', // Ablage der Twins im Speicher (Speicher & Twins)
  // Gastgeben: Speicher, Zugaenge, Adresse, Veroeffentlichen.
  ingestionStorage: 'owner', // Verbindungszeichenkette
  adresse: 'owner',
  mindestFreigabe: 'owner',
  // Gemischt: Modell und Vorlagenwahl sind Begleiten, Verbindung und Schluessel Gastgeben.
  secretaryService: { einrichten: new Set(['llmModel', 'template']) },
  // Gemischt: Texte und Aussehen fuer Besucher sind Begleiten; oeffentlich, Adresse, Website, Schluessel Gastgeben.
  publicPublishing: {
    einrichten: new Set([
      'publicName', 'description', 'localized', 'icon', 'backgroundImageUrl', 'logoUrl',
      'gallery', 'story', 'mitreden', 'siteTheme', 'carpetEnabled',
    ]),
  },
} satisfies Record<keyof StorageConfig, FeldStufe | Gemischt>

/** Vergleich unabhaengig von Schluessel-Reihenfolge und `undefined`-Eintraegen. */
function gleich(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
  return isDeepStrictEqual(norm(a), norm(b))
}

function alsObjekt(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

/**
 * Owner-Felder, die sich zwischen `alt` und `neu` unterscheiden. Felder
 * ausserhalb von `config` (Name, Speichertyp, Pfad, Speicher-Verbindung)
 * sind immer Gastgeben. Pfade wie
 * `config.publicPublishing.slugName`). Leer = die Aenderung liegt ganz im
 * Begleiten. `neu` ist der Stand NACH dem Zusammenfuehren in der Route
 * (inkl. `preserveMaskedSecrets`), damit maskierte Geheimnisse nicht als
 * Aenderung zaehlen.
 */
export function geaenderteOwnerFelder(alt: Library, neu: Library): string[] {
  const ergebnis: string[] = []
  const altRest = { ...alt, config: undefined }
  const neuRest = { ...neu, config: undefined }
  for (const key of new Set([...Object.keys(altRest), ...Object.keys(neuRest)])) {
    if (!gleich((altRest as Record<string, unknown>)[key], (neuRest as Record<string, unknown>)[key])) ergebnis.push(key)
  }
  const altCfg = alsObjekt(alt.config)
  const neuCfg = alsObjekt(neu.config)
  for (const key of new Set([...Object.keys(altCfg), ...Object.keys(neuCfg)])) {
    if (gleich(altCfg[key], neuCfg[key])) continue
    const stufe = (CONFIG_FELDER as Record<string, FeldStufe | Gemischt | undefined>)[key]
    if (stufe === undefined) ergebnis.push(`config.${key} (nicht eingeordnet)`)
    else if (stufe === 'owner') ergebnis.push(`config.${key}`)
    else if (stufe !== 'einrichten') {
      const a = alsObjekt(altCfg[key])
      const n = alsObjekt(neuCfg[key])
      for (const sub of new Set([...Object.keys(a), ...Object.keys(n)])) {
        if (!stufe.einrichten.has(sub) && !gleich(a[sub], n[sub])) ergebnis.push(`config.${key}.${sub}`)
      }
    }
  }
  return ergebnis
}
