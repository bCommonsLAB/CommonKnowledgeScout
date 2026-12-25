/**
 * @fileoverview Felder der Urheberschaft am Stueck (ADR 0011 Punkt 2, Welle Z1).
 *
 * Drei flache Felder mit der normalisierten E-Mail einer PERSON:
 * - `erstellt_von`: wer dieses Stueck erstellt hat (Markdown-Datei, Transkript,
 *   Transformation). `generated_by` bleibt daneben die Maschine.
 * - `im_namen_von`: Besitzer der Library, nur wenn mit dessen Speicherzugang
 *   gearbeitet wurde (geliehener Zugang).
 * - `quelle_erstellt_von`: am Twin, wer die QUELLE hochgeladen hat.
 *
 * Fehlt ein Feld, heisst das „nicht bekannt“ — es wird nie geraten.
 *
 * Die Felder sind INTERN: Am Index-Eintrag stehen sie nur auf oberster Ebene,
 * nie in `docMetaJson`, weil dieses an anonyme Besucher ausgeliefert wird.
 *
 * Rein, ohne Server-Abhaengigkeit.
 *
 * @module urheberschaft
 */

export const ERSTELLT_VON = 'erstellt_von'
export const IM_NAMEN_VON = 'im_namen_von'
export const QUELLE_ERSTELLT_VON = 'quelle_erstellt_von'

export const URHEBER_FELDER = [ERSTELLT_VON, IM_NAMEN_VON, QUELLE_ERSTELLT_VON] as const
export type UrheberFeld = (typeof URHEBER_FELDER)[number]
export type UrheberWerte = Partial<Record<UrheberFeld, string>>

/** Liest die drei Felder; leere und nicht-textliche Werte zaehlen als „nicht angegeben“. */
export function leseUrheberFelder(meta: Record<string, unknown> | null | undefined): UrheberWerte {
  const werte: UrheberWerte = {}
  for (const feld of URHEBER_FELDER) {
    const wert = meta?.[feld]
    if (typeof wert === 'string' && wert.trim() !== '') werte[feld] = wert.trim().toLowerCase()
  }
  return werte
}

/** Kopie ohne die drei Felder — fuer alles, was Besucher sehen koennen. */
export function ohneUrheberFelder<T extends Record<string, unknown>>(meta: T): T {
  const kopie: Record<string, unknown> = { ...meta }
  for (const feld of URHEBER_FELDER) delete kopie[feld]
  return kopie as T
}

/**
 * Meta-Dokument des Index: Felder aus `docMetaJson` auf die oberste Ebene
 * heben und dort entfernen. Ein schon oben gesetzter Wert gewinnt. Aufgerufen
 * am Engpass aller vollstaendigen Schreibwege (`upsertVectorMeta`).
 */
export function hebeUrheberFelder<T extends object>(metaDoc: T): T {
  const json = (metaDoc as { docMetaJson?: unknown }).docMetaJson
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return metaDoc
  const werte = { ...leseUrheberFelder(json as Record<string, unknown>), ...leseUrheberFelder(metaDoc as Record<string, unknown>) }
  return { ...metaDoc, ...werte, docMetaJson: ohneUrheberFelder(json as Record<string, unknown>) }
}

/**
 * Alle drei Felder fuer das Meta-Dokument eines Ingests, fehlende als `null`:
 * Gespeichert wird per `$set`, ein weggelassener Schluessel liesse den Wert
 * eines frueheren Laufs stehen und nennte die falsche Person.
 */
export function urheberFelderFuerIndex(meta: Record<string, unknown>): Record<UrheberFeld, string | null> {
  const werte = leseUrheberFelder(meta)
  return {
    [ERSTELLT_VON]: werte[ERSTELLT_VON] ?? null,
    [IM_NAMEN_VON]: werte[IM_NAMEN_VON] ?? null,
    [QUELLE_ERSTELLT_VON]: werte[QUELLE_ERSTELLT_VON] ?? null,
  }
}
