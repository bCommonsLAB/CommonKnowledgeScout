/**
 * @fileoverview Datenformen fuer Hand-Korrekturen an Uebersetzungen.
 *
 * @description
 * Gespeichert wird am Galerie-Eintrag (`docMetaJson`), neben `translations`:
 *
 *  - `translationOverrides.<locale>`: was ein Mensch korrigiert hat. Bleibt beim
 *    Neu-Uebersetzen und beim Neu-Einlesen stehen.
 *  - `translationMachine.<locale>`: die maschinelle Fassung der Textfelder VOR
 *    dem Einsetzen der Korrekturen — zum Vergleichen und Zuruecknehmen.
 *  - `translationSource.<locale>`: Fingerabdruck des Originals zum Zeitpunkt der
 *    Uebersetzung. Weicht er ab, ist die Uebersetzung ueberholt.
 *
 * `translations.<gallery|detail>.<locale>` traegt weiter die WIRKSAME Fassung
 * (maschinell + Korrekturen); alle Leser bleiben unveraendert.
 *
 * @module doc-translations
 */

import type { SectionMode } from './sections'

/** Schluessel des Seitentexts unter den uebersetzbaren Feldern. */
export const MARKDOWN_KEY = 'markdown'

export interface FieldOverride {
  value: string
  /** Fingerabdruck des Originals, gegen das korrigiert wurde. */
  sourceHash: string
  by: string
  at: string
}

export interface SectionOverride extends FieldOverride {
  /** Position des Abschnitts im Original zum Zeitpunkt der Korrektur. */
  index: number
}

export interface LocaleOverrides {
  fields: Record<string, FieldOverride>
  sections: SectionOverride[]
}

export interface SourceSnapshot {
  mode: SectionMode
  fields: Record<string, string>
  sections: string[]
}

/** Zustand eines Felds oder Abschnitts in einer Sprache. */
export type RowStatus = 'machine' | 'manual' | 'outdated' | 'missing'

/** Stand des Uebersetzungs-Jobs einer Sprache. */
export type LocaleJobStatus = 'done' | 'pending' | 'failed' | 'missing'

export interface TranslationRow {
  /** `field:<key>` oder `section:<index>`. */
  id: string
  kind: 'field' | 'section'
  fieldKey: string
  sectionIndex?: number
  label: string
  original: string
  /** Wirksame Uebersetzung; `null`, wenn es noch keine gibt. */
  translation: string | null
  /** Maschinelle Fassung — nur gesetzt, wenn von Hand korrigiert wurde. */
  machine: string | null
  status: RowStatus
  /** `by` nur fuer Mitgestaltende (`ohneKorrekturPersonen`). */
  manual?: { by?: string; at: string }
}

/** Korrektur, deren Abschnitt es im Original nicht mehr gibt. */
export interface OrphanOverride {
  index: number
  value: string
  /** Nur fuer Mitgestaltende. */
  by?: string
  at: string
}

export interface LocaleState {
  locale: string
  jobStatus: LocaleJobStatus
  error?: string
  rows: TranslationRow[]
  counts: Record<RowStatus, number>
  /** Gesetzt, wenn der Seitentext nicht je Abschnitt gezeigt werden kann — mit Grund. */
  sectionNote?: string
  orphans: OrphanOverride[]
}

export interface DocTranslationsState {
  /** false = kein Galerie-Eintrag zu dieser Datei (noch nicht publiziert). */
  exists: boolean
  sourceLocale: string | null
  viewType: string | null
  canEdit: boolean
  locales: LocaleState[]
}

/** Ziel einer Aktion: ein Feld, ein Abschnitt des Seitentexts oder eine verwaiste Korrektur. */
export type RowTarget =
  | { kind: 'field'; fieldKey: string }
  | { kind: 'section'; index: number }
  | { kind: 'orphan'; index: number }
