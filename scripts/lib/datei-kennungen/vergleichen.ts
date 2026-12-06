/**
 * @fileoverview Vergleich zweier Kennungs-Messungen (reine Funktionen, ohne I/O).
 *
 * Gepaart wird ueber den Pfad-Hash. Eintraege, die nur auf einer Seite stehen,
 * werden getrennt gezaehlt; Datei-Eintraege, die ohne Pfad-Gegenstueck zu
 * (Inode, Groesse, Aenderungszeit) passen, zaehlen als umgezogen/umbenannt.
 * Nichts wird stillschweigend angenommen: Fehler und unerklaerte Abweichungen
 * haben eigene Zaehler.
 */

import { BESTANDTEIL_NAMEN, IN_KENNUNG, type Bestandteile, type MessDatei, type MessEintrag } from './typen'

export const BEISPIELE_MAX = 5

export interface Beispiele {
  anzahl: number
  beispiele: string[]
}

export interface UmzugErgebnis {
  paare: number
  gleicheKennung: number
  andereKennung: number
  abweichend: Record<string, Beispiele>
}

export interface Vergleich {
  eintraegeLinks: number
  eintraegeRechts: number
  gleich: number
  andereKennung: number
  /** Kennung anders, aber kein Bestandteil der Kennung erklaert es. */
  ungeklaert: Beispiele
  /** Je Bestandteil, der bei abweichender Kennung abweicht (und in die Kennung eingeht). */
  abweichend: Record<string, Beispiele>
  /** Bestandteile, die nicht in die Kennung eingehen, aber abweichen (z. B. Erstellzeit). */
  nurInfo: Record<string, Beispiele>
  artVerschieden: Beispiele
  nurLinks: Beispiele
  nurRechts: Beispiele
  umgezogen: UmzugErgebnis
  fehlerLinks: Beispiele
  fehlerRechts: Beispiele
  /** Auf einer Seite gemessen, auf der anderen mit Fehler. */
  fehlerGegenseite: Beispiele
  abgeschnittenLinks: boolean
  abgeschnittenRechts: boolean
}

function leer(): Beispiele {
  return { anzahl: 0, beispiele: [] }
}

function zaehle(ziel: Beispiele, beispiel: string): void {
  ziel.anzahl += 1
  if (ziel.beispiele.length < BEISPIELE_MAX) ziel.beispiele.push(beispiel)
}

function zaehleJe(ziel: Record<string, Beispiele>, schluessel: string, beispiel: string): void {
  zaehle((ziel[schluessel] ??= leer()), beispiel)
}

function kurz(e: { pfadHash: string; endung: string }): string {
  return `${e.pfadHash.slice(0, 8)}${e.endung}`
}

function wert(e: MessEintrag, name: keyof Bestandteile): string {
  const v = e.bestandteile[name]
  return v === null ? 'leer' : String(v)
}

/** Namen der Bestandteile, die bei zwei Eintraegen verschieden sind. */
export function abweichendeBestandteile(a: MessEintrag, b: MessEintrag): Array<keyof Bestandteile> {
  return BESTANDTEIL_NAMEN.filter((name) => a.bestandteile[name] !== b.bestandteile[name])
}

function umzugsSchluessel(e: MessEintrag): string | null {
  if (e.art !== 'datei') return null
  const b = e.bestandteile
  const kern = b.inode !== '0' ? `i:${b.inode}` : `k:${b.kopfHash4k ?? 'leer'}`
  return `${kern}|${b.groesse}|${b.mtimeMs}`
}

/** Paart Einzel-Eintraege ueber den Umzugsschluessel; mehrdeutige Schluessel bleiben ungepaart. */
function paareUmzuege(links: MessEintrag[], rechts: MessEintrag[]): Array<[MessEintrag, MessEintrag]> {
  const index = (liste: MessEintrag[]): Map<string, MessEintrag[]> => {
    const karte = new Map<string, MessEintrag[]>()
    for (const e of liste) {
      const s = umzugsSchluessel(e)
      if (s !== null) karte.set(s, [...(karte.get(s) ?? []), e])
    }
    return karte
  }
  const l = index(links)
  const r = index(rechts)
  const paare: Array<[MessEintrag, MessEintrag]> = []
  for (const [schluessel, ls] of l) {
    const rs = r.get(schluessel)
    if (ls.length === 1 && rs?.length === 1) paare.push([ls[0], rs[0]])
  }
  return paare
}

export function vergleiche(links: MessDatei, rechts: MessDatei): Vergleich {
  const e = (d: MessDatei): Map<string, MessEintrag> => new Map(d.eintraege.map((x) => [x.pfadHash, x]))
  const el = e(links)
  const er = e(rechts)
  const fl = new Map(links.fehler.map((x) => [x.pfadHash, x]))
  const fr = new Map(rechts.fehler.map((x) => [x.pfadHash, x]))
  const v: Vergleich = {
    eintraegeLinks: el.size, eintraegeRechts: er.size, gleich: 0, andereKennung: 0,
    ungeklaert: leer(), abweichend: {}, nurInfo: {}, artVerschieden: leer(),
    nurLinks: leer(), nurRechts: leer(),
    umgezogen: { paare: 0, gleicheKennung: 0, andereKennung: 0, abweichend: {} },
    fehlerLinks: leer(), fehlerRechts: leer(), fehlerGegenseite: leer(),
    abgeschnittenLinks: links.abgeschnitten, abgeschnittenRechts: rechts.abgeschnitten,
  }
  for (const f of links.fehler) zaehle(v.fehlerLinks, `${kurz(f)}: ${f.grund}`)
  for (const f of rechts.fehler) zaehle(v.fehlerRechts, `${kurz(f)}: ${f.grund}`)

  const losLinks: MessEintrag[] = []
  const losRechts: MessEintrag[] = []
  for (const [hash, a] of el) {
    const b = er.get(hash)
    if (!b) {
      if (fr.has(hash)) zaehle(v.fehlerGegenseite, `${kurz(a)}: rechts Fehler`)
      else losLinks.push(a)
      continue
    }
    if (a.art !== b.art) { zaehle(v.artVerschieden, `${kurz(a)}: ${a.art} / ${b.art}`); continue }
    const diffs = abweichendeBestandteile(a, b)
    const idDiffs = diffs.filter((n) => IN_KENNUNG[a.art].has(n))
    for (const n of diffs.filter((n) => !IN_KENNUNG[a.art].has(n))) {
      zaehleJe(v.nurInfo, n, `${kurz(a)}: ${wert(a, n)} / ${wert(b, n)}`)
    }
    if (a.kennung === b.kennung) { v.gleich += 1; continue }
    v.andereKennung += 1
    if (idDiffs.length === 0) zaehle(v.ungeklaert, `${kurz(a)}: ${a.kennung} / ${b.kennung}`)
    for (const n of idDiffs) zaehleJe(v.abweichend, n, `${kurz(a)}: ${wert(a, n)} / ${wert(b, n)}`)
  }
  for (const [hash, b] of er) {
    if (el.has(hash)) continue
    if (fl.has(hash)) zaehle(v.fehlerGegenseite, `${kurz(b)}: links Fehler`)
    else losRechts.push(b)
  }

  const gepaart = paareUmzuege(losLinks, losRechts)
  const gepaartLinks = new Set(gepaart.map(([a]) => a.pfadHash))
  const gepaartRechts = new Set(gepaart.map(([, b]) => b.pfadHash))
  for (const [a, b] of gepaart) {
    v.umgezogen.paare += 1
    if (a.kennung === b.kennung) { v.umgezogen.gleicheKennung += 1; continue }
    v.umgezogen.andereKennung += 1
    for (const n of abweichendeBestandteile(a, b).filter((n) => IN_KENNUNG[a.art].has(n))) {
      zaehleJe(v.umgezogen.abweichend, n, `${kurz(a)} -> ${kurz(b)}: ${wert(a, n)} / ${wert(b, n)}`)
    }
  }
  for (const a of losLinks) if (!gepaartLinks.has(a.pfadHash)) zaehle(v.nurLinks, `${kurz(a)} (${a.art})`)
  for (const b of losRechts) if (!gepaartRechts.has(b.pfadHash)) zaehle(v.nurRechts, `${kurz(b)} (${b.art})`)
  return v
}
