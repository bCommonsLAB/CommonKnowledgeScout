/**
 * @fileoverview Inhaltsverzeichnis eines Buch-Transkripts finden.
 *
 * @description
 * Quelle des Kapitelgerüsts ist das Inhaltsverzeichnis im Transkript (Befund
 * 12.12.2026: das `toc` des ersten Laufs war weitgehend richtig, das
 * Modell-Gerüst nicht). Hier wird nur der BEREICH bestimmt — welche Seiten das
 * Verzeichnis traegt; das Lesen der Eintraege macht ein kleiner Modellaufruf,
 * dessen Antwort danach deterministisch gegen diesen Text geprueft wird.
 *
 * Ohne erkennbares Verzeichnis laeuft der Buch-Ablauf nicht (Weiche in
 * buch-weiche.ts): Ueberschriften allein sind als Gerüst zu unzuverlaessig.
 *
 * @module external-jobs/buch
 */

import type { BuchSeite } from './buch-seiten'

export interface Verzeichnisbereich {
  /** Erste und letzte PDF-Seite des Verzeichnisses. */
  vonSeite: number
  bisSeite: number
  /** Text, den der Gerüst-Aufruf liest und gegen den Titel geprueft werden. */
  text: string
}

const VERZEICHNIS_KOPF = /^\s*#{0,6}\s*(inhalt|inhaltsverzeichnis|contents|table of contents|sommario|indice|índice|table des matières|sumario|sumário)\s*:?\s*$/im

/**
 * true, wenn der Titel die Ueberschrift des Verzeichnisses selbst ist
 * („Inhalt"). Sie ist kein Kapitel; ein Titel aus einem Wort findet sich
 * sonst irgendwo im Vorspann und landet auf einer falschen Seite.
 */
export function istVerzeichnisKopf(titel: string): boolean {
  return new RegExp(VERZEICHNIS_KOPF.source, 'i').test(titel.trim())
}

/**
 * Zeile, die auf eine Seitenzahl endet: „Titel | 55", „Titel ..... 55", „Titel … 55", „Titel   55"
 * — oder Tabellenzeile „|  Titel | 55  |": So schreibt die Extraktion Verzeichnisse mit
 * Spalten (Befund 13.12.2026: drei Bücher liefen ohne Buch-Ablauf, weil die Zeilen auf „|" enden).
 */
const ZEILE_MIT_SEITENZAHL = /(\||\.{2,}|…|\s)\s*\d{1,4}\s*\|?\s*$/

/** Hoechstens so viele Seiten traegt ein Verzeichnis (Schutz gegen Weiterlaufen in den Text). */
const MAX_VERZEICHNIS_SEITEN = 20

function zeilenMitSeitenzahl(text: string): number {
  return text.split('\n').filter((z) => ZEILE_MIT_SEITENZAHL.test(z.trim())).length
}

/**
 * Sucht das Inhaltsverzeichnis in den vorderen Seiten (erste 40 Seiten oder
 * erstes Fuenftel, je nachdem was groesser ist). Folgeseiten gehoeren dazu,
 * solange sie mindestens zwei Zeilen mit Seitenzahl am Ende tragen.
 */
export function findeInhaltsverzeichnis(seiten: BuchSeite[]): Verzeichnisbereich | null {
  const vorne = seiten.slice(0, Math.max(40, Math.ceil(seiten.length / 5)))
  const startIndex = vorne.findIndex((s) => VERZEICHNIS_KOPF.test(s.text) && zeilenMitSeitenzahl(s.text) >= 2)
  if (startIndex < 0) return null
  const teil: BuchSeite[] = [seiten[startIndex]]
  for (let i = startIndex + 1; i < seiten.length && teil.length < MAX_VERZEICHNIS_SEITEN; i++) {
    if (zeilenMitSeitenzahl(seiten[i].text) < 2) break
    teil.push(seiten[i])
  }
  return {
    vonSeite: teil[0].nr,
    bisSeite: teil[teil.length - 1].nr,
    text: teil.map((s) => `--- Seite ${s.nr} ---\n${s.text}`).join('\n\n'),
  }
}
