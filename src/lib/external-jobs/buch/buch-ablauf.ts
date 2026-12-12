/**
 * @fileoverview Buch-Ablauf: Gerüst aus der Quelle, Zusammenfassungen in Fenstern.
 *
 * @description
 * Owner-Vorgabe 12.12.2026 (Handover „Buch-Transformation"):
 * 1. Gerüst — ein kleiner Aufruf liest das Inhaltsverzeichnis, die Seiten
 *    legt der Code fest (buch-geruest.ts).
 * 2. Fenster — aufeinander folgende Kapitel in Bloecken von
 *    `chapters_window_chars` Zeichen; ein Aufruf je Block fasst jedes
 *    Kapitel einzeln zusammen (statt eines Aufrufs je Kapitel).
 * 3. Teile — Kapitel mit Unterkapiteln und ueberlange Kapitel aus den
 *    Zusammenfassungen ihrer Bestandteile.
 * 4. Ganzes — die Vorlage der Library bekommt Vorspann + Gerüst mit allen
 *    Zusammenfassungen statt des Rohtexts (in phase-template.ts).
 *
 * Kein Aufruf sieht das ganze Buch: gegen „Lost in the Middle" und gegen
 * Kontextueberlauf bei 700+ Seiten.
 *
 * @module external-jobs/buch
 */

import { letzteSeite, seitenAusTranskript } from './buch-seiten'
import { findeInhaltsverzeichnis, ueberschriftenListe } from './buch-inhaltsverzeichnis'
import { bildeGeruest, type GeruestEintrag } from './buch-geruest'
import { leseVerzeichnisEintraege } from './buch-antworten'
import { planeFenster } from './buch-fenster'
import { ganzesEingabe, stueckText, teilBlock, type Zusammenfassung } from './buch-eingaben'
import { fasseListeZusammen, rufeVorlage, type BuchRahmen } from './buch-aufrufe'
import { VORLAGE_FENSTER, VORLAGE_GERUEST, VORLAGE_TEILE } from './buch-vorlagen'

export interface BuchErgebnis {
  /** Eingabe fuer den Aufruf mit der Library-Vorlage (Vorspann + Gerüst). */
  eingabeGanzes: string
  chapters: Array<Record<string, unknown>>
  toc: Array<{ title: string; page: number; level: number }>
  pages: number
  quelle: 'inhaltsverzeichnis' | 'ueberschriften'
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

function kapitelEintrag(e: GeruestEintrag, z: Zusammenfassung | undefined): Record<string, unknown> {
  return {
    title: e.title,
    level: e.level,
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

export async function fuehreBuchAblaufAus(r: BuchRahmen, transkript: string, fensterZeichen: number): Promise<BuchErgebnis> {
  const seiten = seitenAusTranskript(transkript)
  const bereich = findeInhaltsverzeichnis(seiten) ?? ueberschriftenListe(seiten)
  if (!bereich) throw new Error('Buch-Ablauf: weder ein Inhaltsverzeichnis noch Überschriften im Transkript gefunden; ohne Gerüst kein kapitelweiser Ablauf.')

  // 1. Gerüst
  const gelesen = leseVerzeichnisEintraege(await rufeVorlage(r, VORLAGE_GERUEST, bereich.text))
  const geruest = bildeGeruest(gelesen.eintraege, bereich, seiten)
  const eintraege = geruest.eintraege
  if (eintraege.length === 0) throw new Error(`Buch-Ablauf: Aus dem ${bereich.art === 'inhaltsverzeichnis' ? 'Inhaltsverzeichnis' : 'Überschriftenverzeichnis'} ließ sich kein Eintrag belegen.`)
  const befunde = [...gelesen.befunde, ...geruest.befunde]
  await r.melde('buch_geruest', { quelle: bereich.art, vonSeite: bereich.vonSeite, bisSeite: bereich.bisSeite, eintraege: eintraege.length, versatz: geruest.versatz, seiten: geruest.seiten, befunde: befunde.length })

  // 2. Fenster
  const nachOrder = new Map(eintraege.map((e) => [e.order, e]))
  const plan = planeFenster(eintraege, seiten, fensterZeichen)
  const stuecke = plan.fenster.flatMap((f) => f.stuecke)
  const fenster = await fasseListeZusammen(r, 'fenster', VORLAGE_FENSTER,
    stuecke.map((s) => ({ schluessel: s.schluessel, text: stueckText(s, nachOrder, seiten) })), fensterZeichen)
  const ergebnisse = new Map<string, Zusammenfassung>(fenster.ergebnisse)
  befunde.push(...fenster.befunde)
  let aufrufe = 1 + fenster.aufrufe

  // 3. Teile — erst ueberlange Kapitel (aus Abschnitten), dann Kapitel mit Unterkapiteln.
  const ueberlang = eintraege.map((_, i) => i).filter((i) => plan.abschnitteJeKapitel.has(eintraege[i].order))
  const mitUnterkapiteln = eintraege.map((_, i) => i).filter((i) => eintraege[i].hatUnterkapitel)
  for (const [schritt, indizes] of [['teile_abschnitte', ueberlang], ['teile', mitUnterkapiteln]] as const) {
    if (indizes.length === 0) continue
    const teile = await fasseListeZusammen(r, schritt, VORLAGE_TEILE, indizes.map((i) => ({
      schluessel: `t${eintraege[i].order}`,
      text: teilBlock(eintraege, i, ergebnisse, plan.abschnitteJeKapitel.get(eintraege[i].order), seiten),
    })), fensterZeichen)
    for (const [k, v] of teile.ergebnisse) ergebnisse.set(k, v)
    befunde.push(...teile.befunde)
    aufrufe += teile.aufrufe
  }

  // 4. Eingabe fuer das Ganze
  const zusammenfassung = (e: GeruestEintrag) => ergebnisse.get(`k${e.order}`) ?? ergebnisse.get(`t${e.order}`)
  const vorspannBis = bereich.art === 'inhaltsverzeichnis' ? bereich.bisSeite : Math.min(5, letzteSeite(seiten))
  await r.melde('buch_zusammenfassungen', { aufrufe, kapitel: eintraege.length, mitZusammenfassung: eintraege.filter((e) => zusammenfassung(e)).length, befunde: befunde.length })
  return {
    eingabeGanzes: ganzesEingabe(eintraege, zusammenfassung, seiten, vorspannBis),
    chapters: eintraege.map((e) => kapitelEintrag(e, zusammenfassung(e))),
    toc: eintraege.map((e) => ({ title: e.title, page: e.tocPage ?? e.startPage, level: e.level })),
    pages: geruest.seiten,
    quelle: bereich.art,
    befunde,
    aufrufe,
    umschlag: umschlagAusSeiteEins(seiten),
  }
}
