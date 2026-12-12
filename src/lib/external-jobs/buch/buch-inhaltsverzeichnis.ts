/**
 * @fileoverview Inhaltsverzeichnis und Ueberschriften eines Buch-Transkripts finden.
 *
 * @description
 * Quelle des Kapitelgerüsts ist das Inhaltsverzeichnis im Transkript (Befund
 * 12.12.2026: das `toc` des ersten Laufs war weitgehend richtig, das
 * Modell-Gerüst nicht). Hier wird nur der BEREICH bestimmt — welche Seiten das
 * Verzeichnis traegt; das Lesen der Eintraege macht ein kleiner Modellaufruf,
 * dessen Antwort danach deterministisch gegen diesen Text geprueft wird.
 *
 * Hat das Werk kein erkennbares Verzeichnis, dienen die Ueberschriften im
 * Text (Markdown-`#`-Zeilen) mit ihrer Seite als Ersatzquelle — ausgewiesen,
 * nicht still.
 *
 * @module external-jobs/buch
 */

import type { BuchSeite } from './buch-seiten'

export interface Verzeichnisbereich {
  art: 'inhaltsverzeichnis' | 'ueberschriften'
  /** Erste und letzte PDF-Seite des Verzeichnisses (bei `ueberschriften`: ganzes Werk). */
  vonSeite: number
  bisSeite: number
  /** Text, den der Gerüst-Aufruf liest und gegen den Titel geprueft werden. */
  text: string
}

const VERZEICHNIS_KOPF = /^\s*#{0,6}\s*(inhalt|inhaltsverzeichnis|contents|table of contents|sommario|indice|índice|table des matières|sumario|sumário)\s*:?\s*$/im

/** Zeile, die auf eine Seitenzahl endet: „Titel | 55", „Titel ..... 55", „Titel … 55", „Titel   55". */
const ZEILE_MIT_SEITENZAHL = /(\||\.{2,}|…|\s)\s*\d{1,4}\s*$/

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
    art: 'inhaltsverzeichnis',
    vonSeite: teil[0].nr,
    bisSeite: teil[teil.length - 1].nr,
    text: teil.map((s) => `--- Seite ${s.nr} ---\n${s.text}`).join('\n\n'),
  }
}

/**
 * Ersatzquelle ohne Verzeichnis: alle Markdown-Ueberschriften des Texts mit
 * ihrer PDF-Seite, eine je Zeile („S. 12 | ## Vorwort"). null, wenn das
 * Transkript keine einzige Ueberschrift hat.
 */
export function ueberschriftenListe(seiten: BuchSeite[]): Verzeichnisbereich | null {
  const zeilen: string[] = []
  for (const s of seiten) {
    for (const z of s.text.split('\n')) {
      const m = /^(#{1,6})\s+(.+?)\s*$/.exec(z)
      if (m) zeilen.push(`S. ${s.nr} | ${m[1]} ${m[2]}`)
    }
  }
  if (zeilen.length === 0) return null
  return {
    art: 'ueberschriften',
    vonSeite: seiten[0].nr,
    bisSeite: seiten[seiten.length - 1].nr,
    text: zeilen.join('\n'),
  }
}
