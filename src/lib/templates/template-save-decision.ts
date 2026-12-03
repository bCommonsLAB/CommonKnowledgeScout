/**
 * Entscheidung beim Speichern der Verarbeitungs-Einstellungen: Darf trotz
 * Unstimmigkeit Vorlage ↔ Inhaltstyp gespeichert werden? (Owner 02.12.2026)
 *
 * - konsistent (ok)                    → speichern.
 * - Hinweis (warn)                     → speichern mit Hinweis.
 * - Unstimmigkeit, Vorlage UNVERAENDERT → speichern mit Warnung: die
 *   Unstimmigkeit bestand schon vorher und darf das Speichern anderer
 *   Felder (z. B. Modellwahl) nicht sperren.
 * - Unstimmigkeit, Vorlage GEAENDERT   → sperren: der Nutzer wuerde sie
 *   gerade erst herstellen.
 *
 * Rein (ohne React), damit die Regel testbar ist.
 */

import type { TemplateConsistencyResult } from './template-consistency'

/** Ort, an dem der Inhaltstyp der Library geaendert wird (Abschnitt Inhaltstyp). */
export const CONTENT_TYPE_SETTINGS_HREF = '/settings/archive#inhaltstyp'

/** Die zwei Auswege — im Toast als Text, im Formular zusaetzlich als Link. */
export const TEMPLATE_MISMATCH_WAYS_OUT =
  'Auswege: im Feld „Vorlage“ eine passende Vorlage oder „Automatisch“ wählen — ' +
  'oder den Inhaltstyp der Bibliothek unter Einstellungen → Archive (Abschnitt Inhaltstyp) ändern.'

export const PREEXISTING_MISMATCH_NOTE =
  'Diese Unstimmigkeit bestand schon vorher; Ihre übrigen Änderungen werden gespeichert.'

export type TemplateSaveAction = 'save' | 'save-with-warning' | 'block'

export interface TemplateSaveDecision {
  action: TemplateSaveAction
  /** Titel fuer Toast; leer bei 'save'. */
  title: string
  /** Vollstaendige Meldung fuer Toast und Hinweis unter dem Feld; leer bei 'save'. */
  message: string
  /** true, wenn der Weg zum Inhaltstyp (Link) angezeigt werden soll. */
  showContentTypeLink: boolean
}

/** Vorlage gegenueber dem geladenen Stand geaendert? (Leerraum zaehlt nicht) */
export function isTemplateChanged(
  loaded: string | undefined | null,
  current: string | undefined | null
): boolean {
  return (loaded ?? '').trim() !== (current ?? '').trim()
}

export function decideTemplateSave(args: {
  consistency: TemplateConsistencyResult
  templateChanged: boolean
}): TemplateSaveDecision {
  const { consistency, templateChanged } = args
  switch (consistency.level) {
    case 'ok':
      return { action: 'save', title: '', message: '', showContentTypeLink: false }
    case 'warn':
      return {
        action: 'save-with-warning',
        title: 'Hinweis zur Vorlage',
        message: consistency.message,
        showContentTypeLink: false,
      }
    case 'error':
      if (templateChanged) {
        return {
          action: 'block',
          title: 'Nicht gespeichert: Vorlage passt nicht zum Inhaltstyp',
          message: `${consistency.message} ${TEMPLATE_MISMATCH_WAYS_OUT}`,
          showContentTypeLink: true,
        }
      }
      return {
        action: 'save-with-warning',
        title: 'Vorlage passt nicht zum Inhaltstyp (bestand schon vorher)',
        message: `${consistency.message} ${PREEXISTING_MISMATCH_NOTE} ${TEMPLATE_MISMATCH_WAYS_OUT}`,
        showContentTypeLink: true,
      }
    default: {
      const unbekannt: never = consistency.level
      throw new Error(`Unbekannte Konsistenz-Stufe: "${String(unbekannt)}"`)
    }
  }
}
