/**
 * @fileoverview Kapitelgerüst eines Buchs aus Verzeichnis-Eintraegen bilden.
 *
 * @description
 * Eingabe: die Eintraege, die der Gerüst-Aufruf aus dem Inhaltsverzeichnis
 * gelesen hat (Titel, Ebene, gedruckte Seite, Autorin/Autor, Art). Diese
 * Datei prueft sie deterministisch und legt die Seiten fest:
 * - Titel muss woertlich (in Vergleichsform) im Verzeichnistext stehen,
 *   sonst wird der Eintrag verworfen und gemeldet — nichts Erfundenes.
 * - Startseite: Fundstelle der Ueberschrift im Text nahe gedruckter Seite +
 *   Versatz; ohne Fundstelle die gerechnete Seite (Herkunft ausgewiesen).
 * - Eintraege ohne Seitenzahl (Teil-Ueberschriften wie „KAPITEL II –
 *   GESTALTEN") beginnen an ihrer Fundstelle oder mit dem naechsten Eintrag.
 * - Endseite: Start des naechsten Eintrags gleicher oder hoeherer Ebene − 1.
 *
 * @module external-jobs/buch
 */

import { letzteSeite, normalisiere, type BuchSeite } from './buch-seiten'
import type { Verzeichnisbereich } from './buch-inhaltsverzeichnis'
import { baueSeitenIndex, fundseiten, haeufigsterVersatz, naechsteFundstelle, startbeleg } from './buch-seitenabgleich'

export type EintragArt = 'inhalt' | 'apparat'

/** Ein Eintrag, wie ihn der Gerüst-Aufruf liefert. */
export interface VerzeichnisEintrag {
  title: string
  level: number
  /** Gedruckte Seite laut Verzeichnis; bei der Ueberschriften-Quelle die PDF-Seite. */
  page: number | null
  author: string
  art: EintragArt
}

export type StartseitenHerkunft = 'ueberschrift' | 'inhaltsverzeichnis' | 'folgeeintrag'

export interface GeruestEintrag {
  order: number
  title: string
  level: number
  author: string
  art: EintragArt
  tocPage: number | null
  startPage: number
  endPage: number
  pageCount: number
  startPageQuelle: StartseitenHerkunft
  startEvidence: string
  /** true, wenn der Eintrag Unterkapitel hat (Zusammenfassung aus den Unterkapiteln). */
  hatUnterkapitel: boolean
}

export interface Geruest {
  eintraege: GeruestEintrag[]
  /** Versatz PDF-Seite − gedruckte Seite (null: nicht bestimmbar). */
  versatz: number | null
  seiten: number
  befunde: string[]
}

export function bildeGeruest(roh: VerzeichnisEintrag[], bereich: Verzeichnisbereich, seiten: BuchSeite[]): Geruest {
  const befunde: string[] = []
  const quelltext = ` ${normalisiere(bereich.text)} `
  const gueltig = roh.filter((e) => {
    const n = normalisiere(e.title)
    if (n && quelltext.includes(` ${n} `)) return true
    befunde.push(`Eintrag verworfen, Titel steht nicht wörtlich im ${bereich.art === 'inhaltsverzeichnis' ? 'Inhaltsverzeichnis' : 'Überschriftenverzeichnis'}: „${e.title}"`)
    return false
  })
  const gesamt = letzteSeite(seiten)
  const index = baueSeitenIndex(seiten)
  const ausgenommen = new Set<number>()
  if (bereich.art === 'inhaltsverzeichnis') for (let p = bereich.vonSeite; p <= bereich.bisSeite; p++) ausgenommen.add(p)
  const funde = gueltig.map((e) => fundseiten(index, e.title, ausgenommen))

  // Bei der Ueberschriften-Quelle sind die Seiten schon PDF-Seiten.
  const versatz = bereich.art === 'ueberschriften'
    ? 0
    : haeufigsterVersatz(gueltig.flatMap((e, i) => (e.page !== null ? [{ gedruckt: e.page, funde: funde[i] }] : [])))
  if (versatz === null) befunde.push('Seitenversatz zwischen Verzeichnis und PDF nicht bestimmbar (keine Überschrift im Text gefunden); Seiten = Verzeichnisseiten.')
  const v = versatz ?? 0

  const start: Array<number | null> = []
  const herkunft: StartseitenHerkunft[] = []
  gueltig.forEach((e, i) => {
    if (e.page === null) { start.push(null); herkunft.push('folgeeintrag'); return }
    const erwartet = Math.min(gesamt, Math.max(1, e.page + v))
    const fund = naechsteFundstelle(funde[i], erwartet)
    start.push(fund ?? erwartet)
    herkunft.push(fund !== null ? 'ueberschrift' : 'inhaltsverzeichnis')
    if (fund === null) befunde.push(`„${e.title}": Überschrift nicht im Text gefunden, Startseite ${erwartet} aus dem Verzeichnis gerechnet.`)
  })
  // Eintraege ohne Seitenzahl: Fundstelle zwischen Vorgaenger und Nachfolger, sonst Start des Nachfolgers.
  for (let i = gueltig.length - 1; i >= 0; i--) {
    if (start[i] !== null) continue
    const vorher = start.slice(0, i).reverse().find((s): s is number => s !== null) ?? 1
    const nachher = start[i + 1] ?? gesamt
    const fund = funde[i].find((f) => f >= vorher && f <= nachher)
    if (fund !== undefined) { start[i] = fund; herkunft[i] = 'ueberschrift' } else start[i] = nachher
  }
  // Reihenfolge des Verzeichnisses ist bindend: ein Start vor dem Vorgaenger ist ein Fehlgriff.
  for (let i = 1; i < gueltig.length; i++) {
    const vorher = start[i - 1] as number
    if ((start[i] as number) < vorher) {
      befunde.push(`„${gueltig[i].title}": Startseite ${start[i]} liegt vor dem vorigen Eintrag (${vorher}); auf ${vorher} gesetzt.`)
      start[i] = vorher
      herkunft[i] = 'folgeeintrag'
    }
  }

  const eintraege: GeruestEintrag[] = gueltig.map((e, i) => {
    const s = start[i] as number
    const naechster = gueltig.findIndex((n, j) => j > i && n.level <= e.level)
    const ende = Math.max(s, naechster >= 0 ? (start[naechster] as number) - 1 : gesamt)
    return {
      order: i + 1,
      title: e.title.trim(),
      level: e.level,
      author: e.author.trim(),
      art: e.art,
      tocPage: bereich.art === 'inhaltsverzeichnis' ? e.page : null,
      startPage: s,
      endPage: ende,
      pageCount: ende - s + 1,
      startPageQuelle: herkunft[i],
      startEvidence: startbeleg(seiten.find((p) => p.nr === s), e.title),
      hatUnterkapitel: i + 1 < gueltig.length && gueltig[i + 1].level > e.level,
    }
  })
  return { eintraege, versatz, seiten: gesamt, befunde }
}
