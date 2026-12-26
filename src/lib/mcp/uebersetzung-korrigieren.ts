/**
 * @fileoverview Reine Helfer fuer `uebersetzungen_lesen` und `uebersetzung_korrigieren`.
 *
 * @description
 * Die Werkzeuge der Bruecke arbeiten auf demselben Zustand wie der Reiter
 * „Uebersetzungen" im Archiv (`src/lib/doc-translations/`). Hier steht nur, was
 * die Bruecke dazu braucht: Zeilen-Kennungen lesen, Ersetzungen anwenden und die
 * Antwort kompakt halten. Alles Unklare ist ein Fehler mit Klartext.
 *
 * @module mcp
 */

import { TranslationInputError } from '@/lib/doc-translations/mutations'
import type { LocaleState, RowTarget, TranslationRow } from '@/lib/doc-translations/types'

/**
 * Zeilen-Kennung wie in `uebersetzungen_lesen`: `field:<schluessel>`,
 * `section:<n>` (Abschnitt, ab 0) oder `orphan:<n>` (verwaiste Korrektur).
 */
export function parseZeile(zeile: string): RowTarget {
  const feld = zeile.match(/^field:([A-Za-z0-9_]+)$/)
  if (feld) return { kind: 'field', fieldKey: feld[1] }
  const abschnitt = zeile.match(/^(section|orphan):(\d+)$/)
  if (abschnitt) return { kind: abschnitt[1] as 'section' | 'orphan', index: Number(abschnitt[2]) }
  throw new TranslationInputError(`Unbekannte Zeile „${zeile}" — erwartet field:<schluessel>, section:<n> oder orphan:<n> aus uebersetzungen_lesen`)
}

export interface Ersetzung {
  alt: string
  neu: string
  alle?: boolean
}

function zaehle(text: string, teil: string): number {
  let anzahl = 0
  for (let i = text.indexOf(teil); i !== -1; i = text.indexOf(teil, i + teil.length)) anzahl += 1
  return anzahl
}

/** Wendet die Ersetzungen der Reihe nach an. `alt` muss genau einmal vorkommen, ausser `alle: true`. */
export function wendeErsetzungenAn(text: string, ersetzungen: Ersetzung[]): string {
  let ergebnis = text
  for (const e of ersetzungen) {
    const anzahl = zaehle(ergebnis, e.alt)
    if (anzahl === 0) throw new TranslationInputError(`Nicht gefunden in der Übersetzung: „${e.alt}"`)
    if (anzahl > 1 && !e.alle) {
      throw new TranslationInputError(`„${e.alt}" kommt ${anzahl}-mal vor — längeren Ausschnitt nennen oder alle: true`)
    }
    ergebnis = ergebnis.split(e.alt).join(e.neu)
  }
  return ergebnis
}

export interface LeseOptionen {
  nurAuffaelliges: boolean
  ohneOriginal: boolean
}

function zeileKompakt(row: TranslationRow, o: LeseOptionen): Record<string, unknown> {
  return {
    zeile: row.id,
    bezeichnung: row.label,
    status: row.status,
    ...(o.ohneOriginal ? {} : { original: row.original }),
    uebersetzung: row.translation,
    ...(row.manual ? { korrigiert: { ...(row.manual.by ? { von: row.manual.by } : {}), am: row.manual.at }, maschinell: row.machine } : {}),
  }
}

/** Antwort je Sprache; `nurAuffaelliges` zeigt nur ueberholte und fehlende Zeilen. */
export function spracheKompakt(l: LocaleState, o: LeseOptionen): Record<string, unknown> {
  const zeilen = o.nurAuffaelliges ? l.rows.filter((r) => r.status === 'outdated' || r.status === 'missing') : l.rows
  return {
    sprache: l.locale,
    jobStatus: l.jobStatus,
    ...(l.error ? { fehler: l.error } : {}),
    zaehler: { maschinell: l.counts.machine, vonHand: l.counts.manual, ueberholt: l.counts.outdated, fehlt: l.counts.missing },
    ...(l.sectionNote ? { hinweis: l.sectionNote } : {}),
    verwaist: l.orphans.map((v) => ({ zeile: `orphan:${v.index}`, text: v.value, ...(v.by ? { von: v.by } : {}), am: v.at })),
    zeilen: zeilen.map((r) => zeileKompakt(r, o)),
  }
}
