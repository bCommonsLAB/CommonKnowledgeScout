/**
 * @fileoverview Eingabetexte der Buch-Aufrufe (Kapitel, Teil, ganzes Werk).
 *
 * @description
 * Reine Funktionen: Aus Gerüst und Seiten entstehen die Texte, die an den
 * Transformer gehen. Kein Aufruf bekommt das ganze Buch — das ist der Kern
 * gegen „Lost in the Middle" und gegen Kontextueberlauf bei 700+ Seiten.
 *
 * @module external-jobs/buch
 */

import { seitenText, type BuchSeite } from './buch-seiten'
import type { GeruestEintrag } from './buch-geruest'
import type { KapitelAntwort } from './buch-antworten'

/** Obergrenze je Kapitel-Aufruf in Zeichen; laengere Kapitel werden in Seitenabschnitte geteilt. */
export const MAX_KAPITEL_ZEICHEN = 180_000

/** Obergrenze fuer den woertlichen Vorspann (Titelei, Impressum, Verzeichnis) im Ganzes-Aufruf. */
export const MAX_VORSPANN_ZEICHEN = 40_000

function kopf(e: GeruestEintrag): string {
  return [
    `Titel: ${e.title}`,
    e.author ? `Autorin/Autor: ${e.author}` : '',
    `Seiten (PDF): ${e.startPage}–${e.endPage}`,
  ].filter(Boolean).join('\n')
}

/** Indizes der direkten Unterkapitel von Eintrag i (naechsttiefere vorhandene Ebene). */
export function direkteUnterkapitel(eintraege: GeruestEintrag[], i: number): number[] {
  const eigene = eintraege[i].level
  const bereich: number[] = []
  for (let j = i + 1; j < eintraege.length && eintraege[j].level > eigene; j++) bereich.push(j)
  if (bereich.length === 0) return []
  const ebene = Math.min(...bereich.map((j) => eintraege[j].level))
  return bereich.filter((j) => eintraege[j].level === ebene)
}

/**
 * Seitenabschnitte eines Kapitels, je hoechstens `maxZeichen` lang. Ein
 * Kapitel unter der Grenze ist EIN Abschnitt. Eine einzelne Seite ueber der
 * Grenze bleibt ein eigener Abschnitt (Seiten werden nicht zerschnitten).
 */
export function seitenabschnitte(e: GeruestEintrag, seiten: BuchSeite[], maxZeichen = MAX_KAPITEL_ZEICHEN): Array<[number, number]> {
  const eigene = seiten.filter((s) => s.nr >= e.startPage && s.nr <= e.endPage)
  const abschnitte: Array<[number, number]> = []
  let von: number | null = null
  let bis = e.startPage
  let laenge = 0
  for (const s of eigene) {
    if (von !== null && laenge + s.text.length > maxZeichen) {
      abschnitte.push([von, bis])
      von = null
      laenge = 0
    }
    if (von === null) von = s.nr
    bis = s.nr
    laenge += s.text.length
  }
  if (von !== null) abschnitte.push([von, bis])
  return abschnitte.length > 0 ? abschnitte : [[e.startPage, e.endPage]]
}

/** Eingabe eines Kapitel-Aufrufs (ganzes Kapitel oder ein Seitenabschnitt davon). */
export function kapitelEingabe(e: GeruestEintrag, seiten: BuchSeite[], von = e.startPage, bis = e.endPage): string {
  const abschnitt = von !== e.startPage || bis !== e.endPage ? `\nAbschnitt: Seiten ${von}–${bis}` : ''
  return `${kopf(e)}${abschnitt}\n\n${seitenText(seiten, von, bis)}`
}

/**
 * Eingabe eines Teil-Aufrufs: Wortlaut der Einleitung (Seiten vor dem ersten
 * Unterkapitel, falls vorhanden) und die Zusammenfassungen der Unterkapitel.
 */
export function teilEingabe(
  e: GeruestEintrag,
  unterkapitel: Array<{ eintrag: GeruestEintrag; antwort: KapitelAntwort | null }>,
  seiten: BuchSeite[],
): string {
  const ersterStart = unterkapitel.length > 0 ? unterkapitel[0].eintrag.startPage : e.endPage + 1
  const einleitung = ersterStart > e.startPage ? `\n\n## Einleitung des Teils (Wortlaut)\n\n${seitenText(seiten, e.startPage, ersterStart - 1)}` : ''
  const liste = unterkapitel.map(({ eintrag, antwort }) => {
    const wer = eintrag.author ? ` — ${eintrag.author}` : ''
    const text = antwort ? antwort.summary : '(ohne Zusammenfassung)'
    return `### ${eintrag.title}${wer} (S. ${eintrag.startPage}–${eintrag.endPage})\n${text}`
  })
  return `${kopf(e)}${einleitung}\n\n## Unterkapitel\n\n${liste.join('\n\n')}`
}

/**
 * Eingabe des Aufrufs fuer das GANZE Werk: woertlicher Vorspann bis zum Ende
 * des Inhaltsverzeichnisses (gekappt) und das Gerüst mit allen
 * Kapitelzusammenfassungen.
 */
export function ganzesEingabe(
  eintraege: GeruestEintrag[],
  antworten: Map<number, KapitelAntwort>,
  seiten: BuchSeite[],
  vorspannBis: number,
): string {
  const vorspannRoh = seitenText(seiten, 1, vorspannBis)
  const vorspann = vorspannRoh.length > MAX_VORSPANN_ZEICHEN ? `${vorspannRoh.slice(0, MAX_VORSPANN_ZEICHEN)}\n[… Vorspann gekürzt]` : vorspannRoh
  const geruest = eintraege.map((e) => {
    const marke = '#'.repeat(Math.min(5, e.level + 2))
    const wer = e.author ? ` — ${e.author}` : ''
    const antwort = antworten.get(e.order)
    const rumpf = antwort ? `${antwort.summary}\nSchlagwörter: ${antwort.keywords.join(', ')}` : '(Apparat, ohne Zusammenfassung)'
    return `${marke} ${e.title}${wer} (S. ${e.startPage}–${e.endPage})\n${rumpf}`
  })
  return `# Vorspann (Seiten 1–${vorspannBis}, Wortlaut)\n\n${vorspann}\n\n# Kapitelgerüst mit Zusammenfassungen\n\n${geruest.join('\n\n')}`
}
