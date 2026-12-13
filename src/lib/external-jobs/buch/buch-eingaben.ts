/**
 * @fileoverview Eingabetexte der Buch-Aufrufe (Fenster, Teile, ganzes Werk).
 *
 * @description
 * Reine Funktionen: Aus Gerüst, Fensterplan und Seiten entstehen die Texte,
 * die an den Transformer gehen. Kein Aufruf bekommt das ganze Buch — das ist
 * der Kern gegen „Lost in the Middle" und gegen Kontextueberlauf bei 700+
 * Seiten.
 *
 * @module external-jobs/buch
 */

import { seitenText, type BuchSeite } from './buch-seiten'
import type { GeruestEintrag } from './buch-geruest'
import type { FensterStueck } from './buch-fenster'

export interface Zusammenfassung {
  summary: string
  keywords: string[]
}

/** Obergrenze fuer den woertlichen Vorspann (Titelei, Impressum, Verzeichnis) im Ganzes-Aufruf. */
export const MAX_VORSPANN_ZEICHEN = 40_000

/** Obergrenze fuer den Wortlaut der Einleitung eines Teils im Teile-Aufruf. */
export const MAX_EINLEITUNG_ZEICHEN = 20_000

function wer(e: GeruestEintrag): string {
  return e.author ? ` — ${e.author}` : ''
}

/** Text eines Fenster-Stuecks: Kopf mit Schluessel, dann Wortlaut. */
export function stueckText(s: FensterStueck, nachOrder: Map<number, GeruestEintrag>, seiten: BuchSeite[]): string {
  const e = nachOrder.get(s.order)
  if (!e) throw new Error(`Buch-Ablauf: Fenster nennt unbekanntes Kapitel ${s.order}.`)
  const abschnitt = s.abschnitt ? `\nAbschnitt: Seiten ${s.von}–${s.bis} von ${e.startPage}–${e.endPage}` : ''
  return `=== [${s.schluessel}] ${e.title}${wer(e)} (S. ${s.von}–${s.bis}) ===${abschnitt}\n\n${seitenText(seiten, s.von, s.bis)}`
}

/** Indizes aller Nachfahren von Eintrag i (bis zum naechsten Eintrag gleicher oder hoeherer Ebene). */
export function nachfahren(eintraege: GeruestEintrag[], i: number): number[] {
  const out: number[] = []
  for (let j = i + 1; j < eintraege.length && eintraege[j].level > eintraege[i].level; j++) out.push(j)
  return out
}

function zusammenfassungVon(e: GeruestEintrag, ergebnisse: Map<string, Zusammenfassung>): Zusammenfassung | undefined {
  return ergebnisse.get(`k${e.order}`) ?? ergebnisse.get(`t${e.order}`)
}

/**
 * Hat ein Teil etwas zusammenzufassen? Ueberlanges Kapitel: mindestens ein
 * Abschnitt mit Zusammenfassung. Kapitel mit Unterkapiteln: mindestens ein
 * Nachfahre ohne eigene Unterkapitel mit Zusammenfassung. Sonst entfaellt
 * der Teile-Aufruf — ein Teil aus lauter Listen (Anhaenge I–IV) bekaeme nur
 * die Titel seiner Unterkapitel nacherzaehlt (Befund 13.12.2026).
 */
export function teilHatInhalt(
  eintraege: GeruestEintrag[], i: number, ergebnisse: Map<string, Zusammenfassung>, abschnitte: string[] | undefined,
): boolean {
  if (abschnitte) return abschnitte.some((s) => ergebnisse.has(s))
  return nachfahren(eintraege, i).some((j) => !eintraege[j].hatUnterkapitel && !!zusammenfassungVon(eintraege[j], ergebnisse))
}

/**
 * Block eines Teils fuer den Teile-Aufruf. Kapitel mit Unterkapiteln:
 * Einleitung (Seiten vor dem ersten Unterkapitel) im Wortlaut, danach die
 * Nachfahren in Reihenfolge — Zwischenueberschriften als Ueberschrift,
 * Kapitel mit ihrer Zusammenfassung. Ueberlanges Kapitel: seine Abschnitte.
 * Bestandteile ohne Zusammenfassung stehen nicht im Block.
 */
export function teilBlock(
  eintraege: GeruestEintrag[],
  i: number,
  ergebnisse: Map<string, Zusammenfassung>,
  abschnitte: string[] | undefined,
  seiten: BuchSeite[],
): string {
  const e = eintraege[i]
  const kopf = `=== [t${e.order}] ${e.title}${wer(e)} (S. ${e.startPage}–${e.endPage}) ===`
  if (abschnitte) {
    const teile = abschnitte.filter((s) => ergebnisse.has(s)).map((s) => `#### Abschnitt ${s}\n${ergebnisse.get(s)?.summary}`)
    return `${kopf}\n\n${teile.join('\n\n')}`
  }
  const nach = nachfahren(eintraege, i)
  const ersterStart = nach.length > 0 ? eintraege[nach[0]].startPage : e.endPage + 1
  let einleitung = ''
  if (ersterStart > e.startPage) {
    const roh = seitenText(seiten, e.startPage, ersterStart - 1)
    einleitung = `\n\nEinleitung (Wortlaut):\n${roh.length > MAX_EINLEITUNG_ZEICHEN ? `${roh.slice(0, MAX_EINLEITUNG_ZEICHEN)} […]` : roh}`
  }
  const mitInhalt = nach.filter((j) => eintraege[j].hatUnterkapitel
    ? teilHatInhalt(eintraege, j, ergebnisse, undefined)
    : !!zusammenfassungVon(eintraege[j], ergebnisse))
  const liste = mitInhalt.map((j) => {
    const n = eintraege[j]
    const marke = '#'.repeat(Math.min(6, 3 + n.level - e.level))
    const rumpf = n.hatUnterkapitel ? '' : `\n${zusammenfassungVon(n, ergebnisse)?.summary}`
    return `${marke} ${n.title}${wer(n)} (S. ${n.startPage}–${n.endPage})${rumpf}`
  })
  return `${kopf}${einleitung}\n\n${liste.join('\n\n')}`
}

/**
 * Eingabe des Aufrufs fuer das GANZE Werk: woertlicher Vorspann (gekappt)
 * und das Gerüst mit allen Zusammenfassungen. `eintraege`: die Eintraege der
 * Gliederung (buch-inhalt.ts), nicht das ganze Verzeichnis.
 */
export function ganzesEingabe(
  eintraege: GeruestEintrag[],
  zusammenfassung: (e: GeruestEintrag) => Zusammenfassung | undefined,
  seiten: BuchSeite[],
  vorspannBis: number,
): string {
  const vorspannRoh = seitenText(seiten, 1, vorspannBis)
  const vorspann = vorspannRoh.length > MAX_VORSPANN_ZEICHEN ? `${vorspannRoh.slice(0, MAX_VORSPANN_ZEICHEN)}\n[… Vorspann gekürzt]` : vorspannRoh
  const geruest = eintraege.map((e) => {
    const marke = '#'.repeat(Math.min(5, e.level + 1))
    const z = zusammenfassung(e)
    const rumpf = z ? `${z.summary}\nSchlagwörter: ${z.keywords.join(', ')}` : '(ohne Zusammenfassung)'
    return `${marke} ${e.title}${wer(e)} (S. ${e.startPage}–${e.endPage})\n${rumpf}`
  })
  return `# Vorspann (Seiten 1–${vorspannBis}, Wortlaut)\n\n${vorspann}\n\n# Kapitelgerüst mit Zusammenfassungen\n\n${geruest.join('\n\n')}`
}
