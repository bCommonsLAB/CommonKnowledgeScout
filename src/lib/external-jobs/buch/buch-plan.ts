/**
 * @fileoverview Arbeitsplan eines Buchs fuer einen Agenten (Bruecke, Owner 13.12.2026).
 *
 * @description
 * Der Agent leistet die Denkarbeit (Verzeichnis lesen, Kapitel
 * zusammenfassen), die Regeln bleiben hier: Aus den vorgelegten
 * Verzeichnis-Eintraegen bildet DERSELBE Code wie im Buch-Ablauf das Gerüst
 * (`bildeGeruest`) und den Fensterplan (`planeFenster`). Der Plan nennt je
 * Schluessel, welche Seiten oder welche anderen Zusammenfassungen ihn
 * speisen — damit Agent und Server von denselben Schluesseln reden.
 *
 * Reine Funktionen, kein Modellaufruf.
 *
 * @module external-jobs/buch
 */

import { seitenAusTranskript, type BuchSeite } from './buch-seiten'
import { findeInhaltsverzeichnis, type Verzeichnisbereich } from './buch-inhaltsverzeichnis'
import { bildeGeruest, type Geruest, type GeruestEintrag } from './buch-geruest'
import { leseVerzeichnisEintraege } from './buch-antworten'
import { planeFenster, type FensterPlan } from './buch-fenster'
import { MAX_EINLEITUNG_ZEICHEN, MAX_VORSPANN_ZEICHEN, nachfahren } from './buch-eingaben'

/** Ein Stueck Wortlaut, das der Agent zusammenfasst. */
export interface PlanStueck {
  schluessel: string
  titel: string
  autor: string
  vonSeite: number
  bisSeite: number
  /** true: Abschnitt eines ueberlangen Kapitels. */
  abschnitt: boolean
}

/** Ein Teil, dessen Zusammenfassung aus anderen Zusammenfassungen entsteht. */
export interface PlanTeil {
  schluessel: string
  titel: string
  vonSeite: number
  bisSeite: number
  grund: 'unterkapitel' | 'ueberlang'
  /** Schluessel der Bestandteile, in Reihenfolge. */
  aus: string[]
  /** Seiten vor dem ersten Unterkapitel (Wortlaut, gekappt); null: keine. */
  einleitung: { vonSeite: number; bisSeite: number; maxZeichen: number } | null
}

export interface BuchPlan {
  verzeichnis: { vonSeite: number; bisSeite: number }
  /** Vorspann fuer das Ganze: Seiten 1 bis hier im Wortlaut (gekappt). */
  vorspann: { bisSeite: number; maxZeichen: number }
  stuecke: PlanStueck[]
  teile: PlanTeil[]
  /** Alle Schluessel, zu denen eine Zusammenfassung vorgelegt werden muss. */
  erwartet: string[]
}

export interface GeplantesBuch {
  seiten: BuchSeite[]
  bereich: Verzeichnisbereich
  geruest: Geruest
  fenster: FensterPlan
  plan: BuchPlan
  /** Befunde aus Lesen und Pruefen des Verzeichnisses. */
  befunde: string[]
}

/** Schluessel, unter dem die Zusammenfassung eines Eintrags liegt; null: Eintrag bekommt keine (Apparat). */
export function schluesselVon(e: GeruestEintrag, fenster: FensterPlan): string | null {
  if (e.hatUnterkapitel || fenster.abschnitteJeKapitel.has(e.order)) return `t${e.order}`
  return e.art === 'inhalt' ? `k${e.order}` : null
}

function baueTeile(eintraege: GeruestEintrag[], fenster: FensterPlan): PlanTeil[] {
  const teile: PlanTeil[] = []
  // Reihenfolge wie im Ablauf: erst ueberlange Kapitel, dann Kapitel mit Unterkapiteln.
  for (const e of eintraege) {
    const abschnitte = fenster.abschnitteJeKapitel.get(e.order)
    if (abschnitte) teile.push({ schluessel: `t${e.order}`, titel: e.title, vonSeite: e.startPage, bisSeite: e.endPage, grund: 'ueberlang', aus: abschnitte, einleitung: null })
  }
  eintraege.forEach((e, i) => {
    if (!e.hatUnterkapitel) return
    const nach = nachfahren(eintraege, i)
    const ersterStart = nach.length > 0 ? eintraege[nach[0]].startPage : e.endPage + 1
    const aus = nach
      .filter((j) => !eintraege[j].hatUnterkapitel)
      .map((j) => schluesselVon(eintraege[j], fenster))
      .filter((s): s is string => s !== null)
    teile.push({
      schluessel: `t${e.order}`, titel: e.title, vonSeite: e.startPage, bisSeite: e.endPage, grund: 'unterkapitel', aus,
      einleitung: ersterStart > e.startPage ? { vonSeite: e.startPage, bisSeite: ersterStart - 1, maxZeichen: MAX_EINLEITUNG_ZEICHEN } : null,
    })
  })
  return teile
}

/**
 * Bildet Gerüst und Plan aus den vorgelegten Verzeichnis-Eintraegen.
 *
 * @throws ohne Inhaltsverzeichnis im Transkript, bei falscher Form von
 * `verzeichnis` oder wenn sich kein Eintrag im Verzeichnistext belegen laesst.
 */
export function planeBuch(transkript: string, verzeichnis: unknown, fensterZeichen: number): GeplantesBuch {
  const seiten = seitenAusTranskript(transkript)
  const bereich = findeInhaltsverzeichnis(seiten)
  if (!bereich) throw new Error('Buch-Ablauf: kein Inhaltsverzeichnis im Transkript; ohne Gerüst kein kapitelweiser Ablauf.')
  const gelesen = leseVerzeichnisEintraege({ eintraege: verzeichnis })
  const geruest = bildeGeruest(gelesen.eintraege, bereich, seiten)
  if (geruest.eintraege.length === 0) throw new Error('Buch-Ablauf: Aus dem Inhaltsverzeichnis ließ sich kein Eintrag belegen.')
  const fenster = planeFenster(geruest.eintraege, seiten, fensterZeichen)
  const nachOrder = new Map(geruest.eintraege.map((e) => [e.order, e]))
  const stuecke: PlanStueck[] = fenster.fenster.flatMap((f) => f.stuecke).map((s) => {
    const e = nachOrder.get(s.order)
    if (!e) throw new Error(`Buch-Ablauf: Fenster nennt unbekanntes Kapitel ${s.order}.`)
    return { schluessel: s.schluessel, titel: e.title, autor: e.author, vonSeite: s.von, bisSeite: s.bis, abschnitt: s.abschnitt }
  })
  const teile = baueTeile(geruest.eintraege, fenster)
  return {
    seiten, bereich, geruest, fenster,
    plan: {
      verzeichnis: { vonSeite: bereich.vonSeite, bisSeite: bereich.bisSeite },
      vorspann: { bisSeite: bereich.bisSeite, maxZeichen: MAX_VORSPANN_ZEICHEN },
      stuecke, teile,
      erwartet: [...stuecke.map((s) => s.schluessel), ...teile.map((t) => t.schluessel)],
    },
    befunde: [...gelesen.befunde, ...geruest.befunde],
  }
}
