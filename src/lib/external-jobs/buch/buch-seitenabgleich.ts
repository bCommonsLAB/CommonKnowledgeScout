/**
 * @fileoverview Startseite eines Verzeichnis-Eintrags im Transkript finden.
 *
 * @description
 * Das Inhaltsverzeichnis nennt GEDRUCKTE Seiten, die Marker im Transkript
 * sind PDF-Seiten (Testfall: Vorwort im Verzeichnis S. 11, Marker
 * `--- Seite 12 ---`). Der Abgleich
 * 1. sucht je Titel die PDF-Seiten, auf denen der Titel im Text steht,
 * 2. bestimmt daraus den haeufigsten Versatz gedruckt → PDF,
 * 3. waehlt je Eintrag die Fundstelle nahe der erwarteten Seite.
 * Kolumnentitel (der Titel steht auf jeder Seite des Beitrags oben) stoeren
 * nicht: gezaehlt wird die ERSTE Fundstelle ab der erwarteten Seite.
 *
 * @module external-jobs/buch
 */

import { normalisiere, type BuchSeite } from './buch-seiten'

/** Erlaubte Abweichung zwischen erwarteter und gefundener Seite. */
export const SEITEN_TOLERANZ = 2

export interface SeitenIndex {
  seiten: BuchSeite[]
  normalisiert: Map<number, string>
}

export function baueSeitenIndex(seiten: BuchSeite[]): SeitenIndex {
  return { seiten, normalisiert: new Map(seiten.map((s) => [s.nr, ` ${normalisiere(s.text)} `])) }
}

/** Suchmuster eines Titels: die ersten Woerter in Vergleichsform. */
export function suchmuster(titel: string, woerter: number): string | null {
  const teile = normalisiere(titel).split(' ').filter(Boolean)
  if (teile.length === 0) return null
  return ` ${teile.slice(0, woerter).join(' ')} `
}

/**
 * PDF-Seiten, auf denen der Titel steht (Verzeichnisseiten ausgenommen).
 * Erst mit bis zu sechs Woertern; ohne Treffer mit drei, damit ein im Text
 * anders umbrochener Untertitel den Fund nicht verhindert.
 */
export function fundseiten(index: SeitenIndex, titel: string, ausgenommen: Set<number>): number[] {
  for (const n of [6, 3]) {
    const muster = suchmuster(titel, n)
    if (!muster) return []
    const treffer: number[] = []
    for (const [nr, text] of index.normalisiert) {
      if (!ausgenommen.has(nr) && text.includes(muster)) treffer.push(nr)
    }
    if (treffer.length > 0) return treffer.sort((a, b) => a - b)
  }
  return []
}

/**
 * Haeufigster Versatz PDF-Seite − gedruckte Seite ueber alle Eintraege mit
 * Fundstelle. Je Eintrag zaehlt die erste Fundstelle ab (gedruckt − Toleranz).
 * Gleichstand: der betragsmaessig kleinere Versatz. null ohne jede Fundstelle.
 */
export function haeufigsterVersatz(paare: Array<{ gedruckt: number; funde: number[] }>): number | null {
  const zaehler = new Map<number, number>()
  for (const { gedruckt, funde } of paare) {
    const erste = funde.find((f) => f >= gedruckt - SEITEN_TOLERANZ)
    if (erste === undefined) continue
    const versatz = erste - gedruckt
    zaehler.set(versatz, (zaehler.get(versatz) ?? 0) + 1)
  }
  let bester: number | null = null
  let besteAnzahl = 0
  for (const [versatz, anzahl] of zaehler) {
    if (anzahl > besteAnzahl || (anzahl === besteAnzahl && bester !== null && Math.abs(versatz) < Math.abs(bester))) {
      bester = versatz
      besteAnzahl = anzahl
    }
  }
  return bester
}

/** Fundstelle naechst der erwarteten Seite innerhalb der Toleranz; bei Gleichstand die fruehere. */
export function naechsteFundstelle(funde: number[], erwartet: number): number | null {
  let beste: number | null = null
  for (const f of funde) {
    const abstand = Math.abs(f - erwartet)
    if (abstand > SEITEN_TOLERANZ) continue
    if (beste === null || abstand < Math.abs(beste - erwartet)) beste = f
  }
  return beste
}

/**
 * Wortlaut ab der Ueberschrift auf der Startseite (≤160 Zeichen) — Beleg,
 * wo das Kapitel beginnt. Leer, wenn die Ueberschrift auf der Seite nicht
 * zeilengenau zu finden ist.
 */
export function startbeleg(seite: BuchSeite | undefined, titel: string): string {
  if (!seite) return ''
  const muster = suchmuster(titel, 3)
  if (!muster) return ''
  const zeilen = seite.text.split('\n')
  for (let i = 0; i < zeilen.length; i++) {
    if (!zeilen[i].trim()) continue
    const ab = zeilen.slice(i, i + 6).join(' ').trim()
    if (` ${normalisiere(ab)} `.startsWith(muster)) {
      return ab.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 160)
    }
  }
  return ''
}
