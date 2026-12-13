/**
 * @fileoverview Ergebnis des Buch-Ablaufs aus Gerüst und Zusammenfassungen bauen.
 *
 * @description
 * Der gemeinsame Abschluss zweier Wege: des Ablaufs mit Modellaufrufen
 * (buch-ablauf.ts) und der vorgelegten Zusammenfassungen eines Agenten
 * (buch-vorgelegt.ts). Reine Funktionen, kein Modellaufruf — Kapitel,
 * Verzeichnis, Ueberblick und die Eingabe fuer das Ganze entstehen fuer
 * beide Wege im selben Code. In `chapters` stehen nur Eintraege mit Inhalt
 * (buch-inhalt.ts); `toc` behaelt das ganze Verzeichnis.
 *
 * @module external-jobs/buch
 */

import type { BuchSeite } from './buch-seiten'
import { waehleUeberblick } from './buch-ueberblick'
import type { GeruestEintrag } from './buch-geruest'
import { ganzesEingabe, type Zusammenfassung } from './buch-eingaben'
import { waehleGliederung, type Gliederung, type Weggelassen } from './buch-inhalt'

export interface BuchErgebnis {
  /** Eingabe fuer den Aufruf mit der Library-Vorlage (Vorspann + Gerüst). */
  eingabeGanzes: string
  /** Gliederung: nur Eintraege mit Inhalt (buch-inhalt.ts). */
  chapters: Array<Record<string, unknown>>
  /** Eintraege des Verzeichnisses, die nicht in `chapters` stehen, mit Grund. */
  weggelassen: Weggelassen[]
  /** Alle Eintraege des Verzeichnisses, auch die weggelassenen. */
  toc: Array<{ title: string; page: number; level: number }>
  pages: number
  befunde: string[]
  /** Zahl der Modellaufrufe vor dem Ganzes-Aufruf. */
  aufrufe: number
  /** Erstes Bild auf PDF-Seite 1 (Umschlag eines gescannten Buchs); null: keines. */
  umschlag: string | null
}

/** Erstes eingebettetes Bild auf Seite 1 — bei Scans der Umschlag. */
export function umschlagAusSeiteEins(seiten: Array<{ nr: number; text: string }>): string | null {
  const eins = seiten.find((s) => s.nr === 1)
  const m = eins ? /!\[[^\]]*\]\(([^)\s]+)\)/.exec(eins.text) : null
  return m ? m[1] : null
}

function kapitelEintrag(e: GeruestEintrag, z: Zusammenfassung | undefined, overview: boolean): Record<string, unknown> {
  return {
    title: e.title,
    level: e.level,
    overview,
    order: e.order,
    startPage: e.startPage,
    endPage: e.endPage,
    pageCount: e.pageCount,
    startEvidence: e.startEvidence,
    summary: z?.summary ?? '',
    keywords: z?.keywords ?? [],
    ...(e.author ? { author: e.author } : {}),
    startPageQuelle: e.startPageQuelle,
  }
}

export interface BuchBausteine {
  eintraege: GeruestEintrag[]
  /** Zusammenfassungen je Schluessel (`k<order>`, `k<order>-<n>`, `t<order>`). */
  ergebnisse: Map<string, Zusammenfassung>
  /** order der Eintraege, die als „ohne Inhalt" gemeldet sind (`kapitelOhneInhalt`). */
  ohneInhalt: ReadonlySet<number>
  seiten: BuchSeite[]
  /** Letzte Seite des Vorspanns (Ende des Inhaltsverzeichnisses). */
  vorspannBis: number
  geruestSeiten: number
  befunde: string[]
  aufrufe: number
}

export interface BuchAbschluss {
  ergebnis: BuchErgebnis
  gliederung: Gliederung
  zusammenfassung: (e: GeruestEintrag) => Zusammenfassung | undefined
  mitZusammenfassung: number
  ueberblickTiefe: number
  ueberblickEintraege: number
}

/**
 * Baut das Ergebnis aus Gerüst und Zusammenfassungen — derselbe Abschluss
 * fuer den Ablauf mit Modellaufrufen und fuer vorgelegte Zusammenfassungen
 * eines Agenten (buch-vorgelegt.ts). Reine Funktion.
 */
export function baueBuchErgebnis(b: BuchBausteine): BuchAbschluss {
  const zusammenfassung = (e: GeruestEintrag) => b.ergebnisse.get(`k${e.order}`) ?? b.ergebnisse.get(`t${e.order}`)
  const gliederung = waehleGliederung(b.eintraege, zusammenfassung, b.ohneInhalt)
  const ueberblick = waehleUeberblick(gliederung.behalten)
  const befunde = [...b.befunde, ...gliederung.befunde, ...(ueberblick.befund ? [ueberblick.befund] : [])]
  return {
    ergebnis: {
      eingabeGanzes: ganzesEingabe(gliederung.behalten, zusammenfassung, b.seiten, b.vorspannBis),
      chapters: gliederung.behalten.map((e) => kapitelEintrag(e, zusammenfassung(e), ueberblick.orders.has(e.order))),
      weggelassen: gliederung.weggelassen,
      toc: b.eintraege.map((e) => ({ title: e.title, page: e.tocPage ?? e.startPage, level: e.level })),
      pages: b.geruestSeiten,
      befunde,
      aufrufe: b.aufrufe,
      umschlag: umschlagAusSeiteEins(b.seiten),
    },
    gliederung,
    zusammenfassung,
    mitZusammenfassung: b.eintraege.filter((e) => zusammenfassung(e)).length,
    ueberblickTiefe: ueberblick.tiefe,
    ueberblickEintraege: ueberblick.orders.size,
  }
}
