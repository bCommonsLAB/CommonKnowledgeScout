/**
 * @fileoverview Hochrechnung des Altbestands: Datenmodell (Welle K5, Plan
 * „Kosten einer Library").
 *
 * Rein, ohne Datenbank. Eine Hochrechnung ist IMMER gekennzeichnet: Sie steht
 * in einem eigenen Dokument mit `herkunft: 'hochgerechnet'` und dem Block
 * `hochrechnung`, nie in `aufrufe`. Ein hochgerechneter Wert wird nie zu einem
 * gemessenen (Owner-Entscheid 29.11.2026).
 */

/**
 * Art der Quelldatei, soweit sie den Preis der Extraktion bestimmt.
 *
 * `aufnahme` fasst Audio und Video zusammen: Beide laufen ueber dieselbe
 * Transkription mit Preis je Sekunde, und die Messwerte des Secretary nennen
 * nicht, welches von beiden ein Lauf war.
 */
export const QUELL_ARTEN = ['pdf', 'aufnahme', 'office', 'bild', 'text', 'sonstige'] as const
export type QuellArt = (typeof QUELL_ARTEN)[number]

/** Einheit einer Hochrechnung; `dokumente`, wenn fuer die Quelle keine Menge gespeichert ist. */
export type HochrechnungEinheit = 'seiten' | 'sekunden' | 'dokumente'

/** Woraus ein Preis je Einheit gebildet wurde — nur Zahlen, keine Namen. */
export interface PreisStichprobe {
  /** Modell-Aufrufe (Zeilen) mit Preis; bei einem Preis je Dokument 0. */
  zeilen: number
  /** Gemessene Jobs, aus denen der Preis stammt. */
  jobs: number
  /** Summe der Menge in der Einheit des Preises. */
  menge: number
  /** Anzahl der Libraries, aus denen die Stichprobe stammt (plattformweit). */
  libraries: number
}

/** Block `hochrechnung` am gespeicherten Dokument. */
export interface VerbrauchHochrechnung {
  /** Kennung des Nachtrag-Laufs; ein neuer Lauf ersetzt alle aelteren. */
  lauf: string
  /** Zeitpunkt des Laufs (ISO-8601, UTC). */
  datum: string
  /** Art der Quellen dieses Postens; `null`, wenn der Schritt nicht nach Art getrennt wird. */
  art: QuellArt | null
  einheit: HochrechnungEinheit
  /** Menge in `einheit` (bei `dokumente` gleich `dokumente`). */
  menge: number
  /** Dokumente, fuer die hochgerechnet wurde. */
  dokumente: number
  /** Preis je Einheit in US-Dollar; 0 bei `ohneModell`. */
  preisJeEinheitUsd: number
  /** `menge` mal `preisJeEinheitUsd`, auf sechs Stellen gerundet. */
  kostenUsd: number
  /** true = der Weg arbeitet ohne Modell (Office, Text): 0 USD, keine Stichprobe noetig. */
  ohneModell: boolean
  stichprobe: PreisStichprobe
}

/** Warum ein Teil des Bestands NICHT hochgerechnet wurde. Jeder Grund ist benannt. */
export const AUSLASS_GRUENDE = ['schon_gemessen', 'ohne_stichprobe', 'unbekannte_art', 'nicht_auszaehlbar'] as const
export type AuslassGrund = (typeof AUSLASS_GRUENDE)[number]

export const AUSLASS_TEXT: Record<AuslassGrund, string> = {
  schon_gemessen: 'schon gemessen: fuer Quelle und Schritt gibt es einen gemessenen Eintrag',
  ohne_stichprobe: 'ohne Stichprobe: kein gemessener Lauf dieser Art, also kein Preis und keine Schaetzung',
  unbekannte_art: 'unbekannte Art der Quelldatei: nicht zugeordnet, nicht geschaetzt',
  nicht_auszaehlbar: 'am Bestand nicht auszaehlbar, ohne Dateiinhalte zu lesen',
}

/** Rundet einen Betrag in US-Dollar auf sechs Nachkommastellen (wie `summiereAufrufe`). */
export function rundeUsd(betrag: number): number {
  return Math.round(betrag * 1e6) / 1e6
}

const ENDUNGEN: ReadonlyArray<[QuellArt, ReadonlySet<string>]> = [
  ['pdf', new Set(['pdf'])],
  ['aufnahme', new Set(['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac', 'mp4', 'mov', 'avi', 'webm', 'mkv', 'mpeg', 'mpg', 'm4v'])],
  ['office', new Set(['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'odt', 'ods', 'odp'])],
  ['bild', new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'])],
  ['text', new Set(['md', 'mdx', 'txt', 'html', 'htm', 'vtt', 'srt'])],
]

/** Art einer Quelle aus der Endung ihres Namens; unbekannte Endungen sind `sonstige` und werden nie geschaetzt. */
export function quellArtAusName(name: string): QuellArt {
  const punkt = name.lastIndexOf('.')
  if (punkt < 0 || punkt === name.length - 1) return 'sonstige'
  const endung = name.slice(punkt + 1).toLowerCase()
  for (const [art, endungen] of ENDUNGEN) if (endungen.has(endung)) return art
  return 'sonstige'
}
