/**
 * @fileoverview Sicht und Eingaben der Uebersetzungs-Werkzeuge (reine Funktionen).
 *
 * @description
 * `uebersetzung_lesen` und `uebersetzung_korrigieren` sind Huellen um denselben
 * Dienst wie der Reiter „Uebersetzungen" im Archiv (`src/lib/doc-translations`).
 * Hier steht nur, was die Bruecke daran anders macht: Zeilen nach Stand filtern,
 * lange Texte kuerzen (und es sagen) und die Kennung einer Zeile in das Ziel der
 * Aktion uebersetzen. Unbekanntes ist ein Fehler mit Klartext, kein Rueckfall.
 *
 * @module mcp
 */

import type { DocTranslationsState, LocaleState, RowStatus, RowTarget, TranslationRow } from '@/lib/doc-translations/types'
import type { MutationAction } from '@/lib/doc-translations/mutations'

/** Stand einer Zeile, wie die Bruecke ihn nennt → Stand im Dienst. */
export const STAND_NACH_STATUS: Readonly<Record<string, RowStatus>> = {
  maschinell: 'machine',
  von_hand: 'manual',
  ueberholt: 'outdated',
  fehlt: 'missing',
}
export const STAND_WERTE = Object.keys(STAND_NACH_STATUS) as [string, ...string[]]

const STAND_VON_STATUS: Readonly<Record<RowStatus, string>> = {
  machine: 'maschinell',
  manual: 'von_hand',
  outdated: 'ueberholt',
  missing: 'fehlt',
}

/** Aktion der Bruecke → Aktion im Dienst; `neu_uebersetzen` laeuft ueber einen Job. */
export const AKTION_NACH_MUTATION: Readonly<Record<string, MutationAction>> = {
  korrigieren: 'save',
  verwerfen: 'discard',
  behalten: 'keep',
}
export const AKTION_WERTE = ['korrigieren', 'verwerfen', 'behalten', 'neu_uebersetzen'] as const

export const MAX_ZEICHEN_VORGABE = 2000

/**
 * Kennung einer Zeile → Ziel der Aktion.
 * `field:<schluessel>`, `section:<n>` (wie in `uebersetzung_lesen`) oder `orphan:<n>`
 * (verwaiste Korrektur, Position aus `verwaist`).
 */
export function zielAusZeile(zeile: string): RowTarget {
  const trenner = zeile.indexOf(':')
  const art = trenner < 0 ? '' : zeile.slice(0, trenner)
  const rest = trenner < 0 ? '' : zeile.slice(trenner + 1)
  if (art === 'field' && rest !== '') return { kind: 'field', fieldKey: rest }
  if ((art === 'section' || art === 'orphan') && /^\d+$/.test(rest)) return { kind: art, index: Number(rest) }
  throw new Error(`Ungueltige Zeile „${zeile}" — erwartet field:<schluessel>, section:<n> oder orphan:<n> (Kennungen aus uebersetzung_lesen)`)
}

interface TextSicht {
  text: string | null
  gekuerzt?: true
  zeichen?: number
}

function kuerze(text: string | null, maxZeichen: number): TextSicht {
  if (text === null) return { text: null }
  if (text.length <= maxZeichen) return { text }
  return { text: text.slice(0, maxZeichen), gekuerzt: true, zeichen: text.length }
}

function zeileSicht(row: TranslationRow, maxZeichen: number): Record<string, unknown> {
  const original = kuerze(row.original, maxZeichen)
  const uebersetzung = kuerze(row.translation, maxZeichen)
  const maschinell = kuerze(row.machine, maxZeichen)
  const gekuerzt = [original, uebersetzung, maschinell].some((t) => t.gekuerzt)
  return {
    zeile: row.id,
    art: row.kind === 'field' ? 'feld' : 'abschnitt',
    bezeichnung: row.label,
    stand: STAND_VON_STATUS[row.status],
    original: original.text,
    uebersetzung: uebersetzung.text,
    ...(row.machine !== null ? { maschinell: maschinell.text } : {}),
    ...(row.manual ? { vonHand: { von: row.manual.by, am: row.manual.at } } : {}),
    ...(gekuerzt ? { gekuerzt: true, zeichen: { original: row.original.length, uebersetzung: row.translation?.length ?? 0 } } : {}),
  }
}

function zaehlerSicht(counts: LocaleState['counts']): Record<string, number> {
  return { maschinell: counts.machine, von_hand: counts.manual, ueberholt: counts.outdated, fehlt: counts.missing }
}

export interface SichtOptionen {
  /** Nur diese Sprache; ohne Angabe alle Sprachen, dann OHNE Zeilen (nur Zaehler). */
  sprache?: string
  /** Nur Zeilen in diesem Stand. */
  stand?: readonly string[]
  /** Nur diese eine Zeile. */
  zeile?: string
  maxZeichen?: number
}

/**
 * Baut die Antwort von `uebersetzung_lesen`. Ohne `sprache` kommt die Uebersicht
 * (Zaehler je Sprache); die Zeilen einer ganzen Seite in allen Sprachen waeren zu gross.
 */
export function uebersetzungsSicht(state: DocTranslationsState, optionen: SichtOptionen): Record<string, unknown> {
  if (!state.exists) throw new Error('Kein Galerie-Eintrag zu dieser Quelle — erst dokument_publizieren')
  const bekannt = state.locales.map((l) => l.locale)
  if (optionen.sprache !== undefined && !bekannt.includes(optionen.sprache)) {
    throw new Error(`Sprache „${optionen.sprache}" ist fuer dieses Dokument nicht vorgesehen — vorhanden: ${bekannt.join(', ') || 'keine'}`)
  }
  const unbekannt = (optionen.stand ?? []).filter((s) => !(s in STAND_NACH_STATUS))
  if (unbekannt.length > 0) throw new Error(`Unbekannter Stand: ${unbekannt.join(', ')} — erlaubt sind ${STAND_WERTE.join(', ')}`)
  const filter = optionen.stand && optionen.stand.length > 0 ? new Set(optionen.stand.map((s) => STAND_NACH_STATUS[s])) : null
  const maxZeichen = optionen.maxZeichen ?? MAX_ZEICHEN_VORGABE
  const mitZeilen = optionen.sprache !== undefined

  const sprachen = state.locales
    .filter((l) => optionen.sprache === undefined || l.locale === optionen.sprache)
    .map((l) => {
      const kopf: Record<string, unknown> = {
        sprache: l.locale,
        jobStand: l.jobStatus,
        ...(l.error ? { fehler: l.error } : {}),
        zaehler: zaehlerSicht(l.counts),
        ...(l.sectionNote ? { abschnittHinweis: l.sectionNote } : {}),
        verwaist: l.orphans.map((o) => ({ zeile: `orphan:${o.index}`, text: kuerze(o.value, maxZeichen).text, von: o.by, am: o.at })),
      }
      if (!mitZeilen) return kopf
      let rows = l.rows
      if (optionen.zeile !== undefined) {
        rows = rows.filter((r) => r.id === optionen.zeile)
        if (rows.length === 0) throw new Error(`Zeile „${optionen.zeile}" gibt es in „${l.locale}" nicht — vorhanden: ${l.rows.map((r) => r.id).join(', ')}`)
      }
      if (filter) rows = rows.filter((r) => filter.has(r.status))
      return { ...kopf, zeilenGesamt: l.rows.length, zeilen: rows.map((r) => zeileSicht(r, maxZeichen)) }
    })

  return {
    quellsprache: state.sourceLocale,
    typ: state.viewType,
    darfAendern: state.canEdit,
    sprachen,
    ...(mitZeilen ? {} : { hinweis: 'Uebersicht ohne Zeilen — mit `sprache` kommen Original und Uebersetzung je Feld und Abschnitt.' }),
  }
}
