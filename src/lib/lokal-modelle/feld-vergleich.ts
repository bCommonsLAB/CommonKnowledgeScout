/**
 * @fileoverview Vergleich eines lokal erzeugten Transformations-Ergebnisses mit der Referenz (Test A).
 *
 * @description
 * Die Referenz ist das gespeicherte Ergebnis des Secretary Service (Cloud-
 * Modell). Je Feld entsteht eine Einordnung und eine Naehe zwischen 0 und 1:
 *
 * - Listen: Ueberschneidung der Eintraege (Jaccard, Gross/Klein egal).
 * - Kurze Werte (bis 60 Zeichen, z. B. Klassifizierung, Datum, Titel):
 *   gleich oder nicht gleich nach Normalisierung.
 * - Lange Texte: Wortueberschneidung (F1). Das misst, ob dieselben Dinge
 *   genannt werden, nicht ob der Text gut ist — dafuer steht die
 *   Gegenueberstellung im Bericht.
 *
 * Pure Funktionen, keine Seiteneffekte.
 */

export const FELD_EINORDNUNGEN = ['beide_leer', 'fehlt', 'zusaetzlich', 'verglichen'] as const
export type FeldEinordnung = (typeof FELD_EINORDNUNGEN)[number]
export type VergleichsArt = 'liste' | 'kurz' | 'lang' | 'keine'

export interface FeldVergleich {
  feld: string
  einordnung: FeldEinordnung
  art: VergleichsArt
  /** 0..1; nur bei `verglichen`. */
  naehe?: number
  lokal: string
  referenz: string
}

const KURZ_GRENZE = 60

function istLeer(wert: unknown): boolean {
  if (wert === undefined || wert === null) return true
  if (typeof wert === 'string') return wert.trim() === ''
  if (Array.isArray(wert)) return wert.length === 0 || wert.every(istLeer)
  return false
}

function normalisiere(s: string): string {
  return s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').replace(/^["'\s]+|["'.\s]+$/g, '')
}

/**
 * Liest einen Wert als Liste, wenn er eine ist. Frontmatter-Referenzen
 * tragen Listen manchmal als JSON-Text (`["a","b"]`).
 */
function alsListe(wert: unknown): string[] | null {
  if (Array.isArray(wert)) return wert.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
  if (typeof wert === 'string' && wert.trim().startsWith('[')) {
    try {
      const geparst: unknown = JSON.parse(wert)
      if (Array.isArray(geparst)) return geparst.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
    } catch {
      return null
    }
  }
  return null
}

function alsText(wert: unknown): string {
  if (wert === undefined || wert === null) return ''
  return typeof wert === 'string' ? wert : JSON.stringify(wert)
}

function woerter(s: string): string[] {
  return normalisiere(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)
}

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a.map(normalisiere))
  const B = new Set(b.map(normalisiere))
  if (A.size === 0 && B.size === 0) return 1
  let schnitt = 0
  for (const x of A) if (B.has(x)) schnitt++
  return schnitt / (A.size + B.size - schnitt)
}

/** Wort-F1 als grobe inhaltliche Naehe zweier Texte. */
export function wortF1(a: string, b: string): number {
  const wa = woerter(a)
  const wb = woerter(b)
  if (wa.length === 0 || wb.length === 0) return 0
  const zaehl = new Map<string, number>()
  for (const w of wb) zaehl.set(w, (zaehl.get(w) ?? 0) + 1)
  let treffer = 0
  for (const w of wa) {
    const n = zaehl.get(w) ?? 0
    if (n > 0) {
      treffer++
      zaehl.set(w, n - 1)
    }
  }
  const p = treffer / wa.length
  const r = treffer / wb.length
  return p + r === 0 ? 0 : (2 * p * r) / (p + r)
}

export function vergleicheFeld(feld: string, lokal: unknown, referenz: unknown): FeldVergleich {
  const basis = { feld, lokal: alsText(lokal), referenz: alsText(referenz) }
  const leerL = istLeer(lokal)
  const leerR = istLeer(referenz)
  if (leerL && leerR) return { ...basis, einordnung: 'beide_leer', art: 'keine' }
  if (leerL) return { ...basis, einordnung: 'fehlt', art: 'keine' }
  if (leerR) return { ...basis, einordnung: 'zusaetzlich', art: 'keine' }
  const listeL = alsListe(lokal)
  const listeR = alsListe(referenz)
  if (listeL || listeR) {
    const naehe = jaccard(listeL ?? [alsText(lokal)], listeR ?? [alsText(referenz)])
    return { ...basis, einordnung: 'verglichen', art: 'liste', naehe }
  }
  if (basis.referenz.length <= KURZ_GRENZE) {
    const naehe = normalisiere(basis.lokal) === normalisiere(basis.referenz) ? 1 : 0
    return { ...basis, einordnung: 'verglichen', art: 'kurz', naehe }
  }
  return { ...basis, einordnung: 'verglichen', art: 'lang', naehe: wortF1(basis.lokal, basis.referenz) }
}

/** Vergleicht alle verlangten Felder; Felder ausserhalb der Vorlage zaehlen nicht. */
export function vergleicheErgebnis(
  felder: string[],
  lokal: Record<string, unknown>,
  referenz: Record<string, unknown>,
): FeldVergleich[] {
  return felder.map((f) => vergleicheFeld(f, lokal[f], referenz[f]))
}

export interface VergleichsSumme {
  felder: number
  /** Anteil der Felder, die die Referenz fuellt und lokal ebenfalls gefuellt sind. */
  abdeckung: number
  /** Mittlere Naehe je Art; null, wenn es kein Feld dieser Art gab. */
  kurzGleich: number | null
  listenNaehe: number | null
  textNaehe: number | null
}

function mittel(werte: number[]): number | null {
  return werte.length === 0 ? null : werte.reduce((s, x) => s + x, 0) / werte.length
}

export function summiere(vergleiche: FeldVergleich[]): VergleichsSumme {
  const mitReferenz = vergleiche.filter((v) => v.einordnung === 'verglichen' || v.einordnung === 'fehlt')
  const gefuellt = vergleiche.filter((v) => v.einordnung === 'verglichen')
  const naeheVon = (art: VergleichsArt) => gefuellt.filter((v) => v.art === art).map((v) => v.naehe ?? 0)
  return {
    felder: vergleiche.length,
    abdeckung: mitReferenz.length === 0 ? 1 : gefuellt.length / mitReferenz.length,
    kurzGleich: mittel(naeheVon('kurz')),
    listenNaehe: mittel(naeheVon('liste')),
    textNaehe: mittel(naeheVon('lang')),
  }
}
