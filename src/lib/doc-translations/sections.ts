/**
 * @fileoverview Seitentext in Abschnitte zerlegen (reine Funktionen).
 *
 * @description
 * Hand-Korrekturen an Uebersetzungen gelten je Abschnitt. Damit Original und
 * Uebersetzung Abschnitt fuer Abschnitt nebeneinander stehen, werden beide mit
 * DERSELBEN Regel zerlegt — die Regel bestimmt das Original:
 *
 *  - `marker`: Der Text traegt Sektions-Bloecke (`<!-- section … -->`), wie die
 *    Seiten der Website. Jeder Block ist ein Abschnitt.
 *  - `heading`: sonst trennt jede Ueberschrift der Ebene 1 oder 2 (ausserhalb
 *    von Code-Bloecken).
 *
 * Die Zerlegung ist verlustfrei: `parts.join('')` ergibt wieder den Text.
 *
 * @module doc-translations
 */

export type SectionMode = 'marker' | 'heading'

export interface SplitResult {
  mode: SectionMode
  /** Abschnitte in Reihenfolge; aneinandergehaengt ergeben sie den Text. */
  parts: string[]
}

const MARKER_START_RE = /<!--\s*section\b[^>]*?-->/g
const HEADING_RE = /^#{1,2}\s+\S/
const FENCE_RE = /^\s*(```|~~~)/

/** Welche Regel fuer diesen Text gilt — entscheidet das Original. */
export function detectSectionMode(markdown: string): SectionMode {
  MARKER_START_RE.lastIndex = 0
  return MARKER_START_RE.test(markdown) ? 'marker' : 'heading'
}

function markerStarts(markdown: string): number[] {
  const starts: number[] = []
  MARKER_START_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = MARKER_START_RE.exec(markdown)) !== null) starts.push(m.index)
  return starts
}

function headingStarts(markdown: string): number[] {
  const starts: number[] = []
  let offset = 0
  let inFence = false
  for (const line of markdown.split('\n')) {
    if (FENCE_RE.test(line)) inFence = !inFence
    else if (!inFence && HEADING_RE.test(line)) starts.push(offset)
    offset += line.length + 1
  }
  return starts
}

/**
 * Zerlegt `markdown` nach `mode`. Text vor dem ersten Trenner ist ein eigener
 * Abschnitt, ausser er besteht nur aus Leerraum — dann haengt er am ersten.
 */
export function splitMarkdownSections(markdown: string, mode: SectionMode): string[] {
  if (markdown.length === 0) return []
  const starts = mode === 'marker' ? markerStarts(markdown) : headingStarts(markdown)
  if (starts.length === 0) return [markdown]
  const cuts = starts.slice()
  if (cuts[0] !== 0) {
    if (markdown.slice(0, cuts[0]).trim() === '') cuts[0] = 0
    else cuts.unshift(0)
  }
  return cuts.map((start, i) => markdown.slice(start, i + 1 < cuts.length ? cuts[i + 1] : markdown.length))
}

/** Zerlegt das Original und nennt die Regel, die dabei galt. */
export function splitOriginal(markdown: string): SplitResult {
  const mode = detectSectionMode(markdown)
  return { mode, parts: splitMarkdownSections(markdown, mode) }
}

/** Leerraum am Ende eines Abschnitts — bleibt beim Ersetzen erhalten. */
export function trailingWhitespace(part: string): string {
  return part.slice(part.trimEnd().length)
}

/** Anzeige-Name eines Abschnitts: seine erste Ueberschrift, sonst die Nummer. */
export function sectionLabel(part: string, index: number): string {
  let inFence = false
  for (const line of part.split('\n')) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence
      continue
    }
    const m = inFence ? null : line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/)
    if (m) return `Abschnitt „${m[1].trim()}“`
  }
  return `Abschnitt ${index + 1}`
}
