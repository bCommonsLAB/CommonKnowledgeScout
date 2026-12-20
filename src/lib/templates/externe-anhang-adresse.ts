/**
 * @fileoverview Externe Adressen in `attachments_url` (Owner 20.12.2026).
 *
 * @description
 * Medienfelder tragen sonst nur Dateinamen aus dem Ordner oder Fragmente des
 * Twins; eine absolute Adresse gilt als Phantom und wird geleert. Fuer Anhaenge
 * gibt es eine Ausnahme: Eine Library, die ihre Originale nicht speichern darf,
 * verlinkt die Original-Adresse (zusammen mit `attachments_order: none`).
 *
 * Nur mit dem Schalter `attachments_order: none` (festes Feld der Vorlage oder
 * Antwort des Modells). Damit das Modell keine Links erfindet, gilt eine Adresse
 * nur, wenn sie woertlich im Material steht, das an die Vorlage ging (Quelltext). Ohne
 * Quelltext gilt keine Adresse — kein stilles Durchwinken.
 *
 * Cover, Galerie und Personenbilder bleiben streng: Dort ist eine Adresse
 * weiterhin ein Phantom.
 *
 * @module templates
 */

/**
 * True bei `attachments_order: none`: Die Library speichert keine Originale. Nur dann
 * nimmt `attachments_url` Adressen an — sonst bliebe eine Adresse, die das Modell aus dem
 * Material abschreibt, stehen, und der Ingest rechnete die PDF-Anhaenge nicht mehr aus
 * den Quellen (Vorlagen ohne Schalter muessen sich verhalten wie vorher).
 * Wirft nicht: Einen unbekannten Wert meldet der Ingest (`anhangReihenfolge`).
 */
export function originaleAbgeschaltet(meta: Record<string, unknown>): boolean {
  return meta['attachments_order'] === 'none'
}

/** Felder, in denen eine belegte externe Adresse zulaessig ist. */
export const FELDER_MIT_EXTERNER_ADRESSE: ReadonlySet<string> = new Set(['attachments_url'])

/** True fuer `http://` und `https://` (Gross-/Kleinschreibung egal). */
export function istWebAdresse(wert: string): boolean {
  return /^https?:\/\//i.test(wert.trim())
}

/**
 * True, wenn `wert` eine Web-Adresse ist, das Feld externe Adressen kennt und
 * die Adresse woertlich im Quelltext steht.
 */
export function istBelegteExterneAdresse(feld: string, wert: string, quelltext: string | undefined): boolean {
  if (!FELDER_MIT_EXTERNER_ADRESSE.has(feld)) return false
  const adresse = wert.trim()
  if (!istWebAdresse(adresse)) return false
  if (typeof quelltext !== 'string' || quelltext.length === 0) return false
  return quelltext.includes(adresse)
}
