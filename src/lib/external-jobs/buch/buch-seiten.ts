/**
 * @fileoverview Seiten eines Buch-Transkripts (Buch-Ablauf, 12.12.2026).
 *
 * @description
 * Das Transkript einer PDF traegt Seitenmarker `--- Seite N ---` (PDF-Seiten,
 * nicht die gedruckten Seitenzahlen). Der Buch-Ablauf schneidet das Transkript
 * an diesen Markern: Kapitel werden als Seitenbereiche ausgeschnitten, und das
 * Gerüst gleicht Ueberschriften seitenweise ab.
 *
 * Reine Funktionen, ohne Speicher und ohne Modell.
 *
 * @module external-jobs/buch
 */

export interface BuchSeite {
  /** PDF-Seite laut Marker (1-basiert). */
  nr: number
  /** Text der Seite ohne Marker. */
  text: string
}

const SEITEN_MARKER = /^---\s*Seite\s*(\d+)\s*---\s*$/gm

/**
 * Zerlegt das Transkript an den Seitenmarkern. Text vor dem ersten Marker
 * gehoert zu keiner Seite und wird nicht zugeordnet.
 *
 * @throws wenn das Transkript keinen einzigen Seitenmarker hat — der
 *   Buch-Ablauf braucht Seiten, ein Rueckfall auf „eine Seite" waere still.
 */
export function seitenAusTranskript(transkript: string): BuchSeite[] {
  const treffer: Array<{ nr: number; start: number; ende: number }> = []
  SEITEN_MARKER.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = SEITEN_MARKER.exec(transkript))) {
    treffer.push({ nr: Number(m[1]), start: m.index, ende: m.index + m[0].length })
  }
  if (treffer.length === 0) {
    throw new Error('Buch-Ablauf: Das Transkript hat keine Seitenmarker („--- Seite N ---"); ohne Seiten lässt sich kein Kapitelgerüst bilden.')
  }
  const seiten: BuchSeite[] = []
  for (let i = 0; i < treffer.length; i++) {
    const bis = i + 1 < treffer.length ? treffer[i + 1].start : transkript.length
    seiten.push({ nr: treffer[i].nr, text: transkript.slice(treffer[i].ende, bis).trim() })
  }
  return seiten
}

/** Hoechste Seitennummer (= Seitenzahl des Werks laut Transkript). */
export function letzteSeite(seiten: BuchSeite[]): number {
  return seiten.reduce((max, s) => (s.nr > max ? s.nr : max), 0)
}

/** Seiten von..bis (einschliesslich) mit ihren Markern, als Eingabe fuer einen Modellaufruf. */
export function seitenText(seiten: BuchSeite[], von: number, bis: number): string {
  return seiten
    .filter((s) => s.nr >= von && s.nr <= bis)
    .map((s) => `--- Seite ${s.nr} ---\n${s.text}`)
    .join('\n\n')
}

/**
 * Vergleichsform fuer Titel und Seitentext: Kleinschrift, ohne Diakritika,
 * ohne Satz- und Sonderzeichen, Trennstriche am Zeilenende zusammengezogen,
 * Leerraum zu einem Leerzeichen. „»Elinor’s Law« – Design-Prinzipien" und
 * „ELINOR'S LAW Design Prinzipien" werden gleich.
 */
export function normalisiere(text: string): string {
  return text
    .replace(/­/g, '')
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, '$1$2')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Zaehlt Saetze grob (Satzzeichen gefolgt von Leerraum oder Ende). */
export function zaehleSaetze(text: string): number {
  // Einzelbuchstaben („z. B.", „d. h.", Initialen) und gaengige Kuerzel beenden keinen Satz.
  const ohneAbkuerzungen = text.replace(/(^|[\s(])(\p{L}|bzw|ca|vgl|Nr|Hg|hg|etc|usw|ebd|Abb|Kap)\.(?=\s)/gu, '$1$2')
  const treffer = ohneAbkuerzungen.match(/[.!?…](?=["“”»«')\]]*(\s|$))/g)
  return treffer ? treffer.length : 0
}

/** Mindestzahl Saetze je Zusammenfassung (Owner-Vorgabe 4–8). */
export const MIN_SAETZE = 4
