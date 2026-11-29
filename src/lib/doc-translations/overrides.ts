/**
 * @fileoverview Hand-Korrekturen zuordnen und in die maschinelle Fassung einsetzen.
 *
 * @description
 * Reine Funktionen, ohne Datenbank. Eine Korrektur an einem Abschnitt haengt am
 * Fingerabdruck des Original-Abschnitts: Rueckt der Abschnitt im Original an eine
 * andere Stelle, wandert die Korrektur mit. Aendert sich sein Text, bleibt sie an
 * ihrer alten Position und gilt als ueberholt — der Mensch entscheidet. Gibt es
 * die Position nicht mehr, ist sie verwaist und wird gemeldet, nie still verworfen.
 *
 * @module doc-translations
 */

import crypto from 'crypto'
import { splitMarkdownSections, splitOriginal, trailingWhitespace } from './sections'
import { MARKDOWN_KEY, type LocaleOverrides, type SectionOverride } from './types'

/** Fingerabdruck eines Texts; Leerraum am Rand zaehlt nicht. */
export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text.trim(), 'utf8').digest('hex').slice(0, 16)
}

export function emptyOverrides(): LocaleOverrides {
  return { fields: {}, sections: [] }
}

/** Liest `translationOverrides.<locale>` defensiv aus den Metadaten. */
export function readOverrides(docMetaJson: Record<string, unknown>, locale: string): LocaleOverrides {
  const all = docMetaJson.translationOverrides as Record<string, Partial<LocaleOverrides>> | undefined
  const raw = all?.[locale]
  if (!raw) return emptyOverrides()
  return { fields: { ...(raw.fields ?? {}) }, sections: Array.isArray(raw.sections) ? raw.sections.slice() : [] }
}

export interface ResolvedSections {
  /** Abschnitts-Position im heutigen Original → Korrektur. */
  byIndex: Map<number, { override: SectionOverride; outdated: boolean }>
  orphans: SectionOverride[]
}

/**
 * Ordnet Abschnitts-Korrekturen dem heutigen Original zu.
 * Reihenfolge: gleicher Fingerabdruck (bevorzugt an der gespeicherten Position),
 * sonst die gespeicherte Position als „ueberholt", sonst verwaist.
 */
export function resolveSectionOverrides(overrides: SectionOverride[], originalHashes: string[]): ResolvedSections {
  const byIndex: ResolvedSections['byIndex'] = new Map()
  const orphans: SectionOverride[] = []
  const pending: SectionOverride[] = []
  for (const ov of overrides) {
    const hits = originalHashes.map((h, i) => (h === ov.sourceHash && !byIndex.has(i) ? i : -1)).filter((i) => i >= 0)
    if (hits.length === 0) {
      pending.push(ov)
      continue
    }
    byIndex.set(hits.includes(ov.index) ? ov.index : hits[0], { override: ov, outdated: false })
  }
  for (const ov of pending) {
    if (ov.index >= 0 && ov.index < originalHashes.length && !byIndex.has(ov.index)) {
      byIndex.set(ov.index, { override: ov, outdated: true })
    } else {
      orphans.push(ov)
    }
  }
  return { byIndex, orphans }
}

export interface ApplyInput {
  /** Original-Seitentext (`docMetaJson.markdown`); `undefined`, wenn der Typ keinen hat. */
  originalMarkdown: string | undefined
  /** Maschinelle Fassung der Textfelder dieser Sprache. */
  machine: Record<string, string>
  overrides: LocaleOverrides
}

/**
 * Setzt die Korrekturen in die maschinelle Fassung ein und liefert die wirksamen
 * Textfelder. Wirft, wenn eine Abschnitts-Korrektur nicht zugeordnet werden kann,
 * weil die Uebersetzung anders gegliedert ist als das Original.
 */
export function applyOverrides(input: ApplyInput): Record<string, string> {
  const { originalMarkdown, machine, overrides } = input
  const effective: Record<string, string> = { ...machine }
  for (const [key, ov] of Object.entries(overrides.fields)) effective[key] = ov.value

  // Eine Korrektur am ganzen Seitentext hat Vorrang vor Abschnitts-Korrekturen.
  if (overrides.fields[MARKDOWN_KEY] || overrides.sections.length === 0) return effective
  const machineMarkdown = machine[MARKDOWN_KEY]
  if (typeof originalMarkdown !== 'string' || originalMarkdown.length === 0) {
    throw new Error('Abschnitts-Korrekturen vorhanden, aber das Dokument hat keinen Seitentext mehr')
  }
  // Noch keine maschinelle Fassung: nichts einzusetzen, die Korrekturen warten.
  if (typeof machineMarkdown !== 'string' || machineMarkdown.length === 0) return effective

  const original = splitOriginal(originalMarkdown)
  const translated = splitMarkdownSections(machineMarkdown, original.mode)
  const resolved = resolveSectionOverrides(overrides.sections, original.parts.map(hashText))
  if (resolved.byIndex.size === 0) return effective
  if (translated.length !== original.parts.length) {
    throw new Error(
      `Hand-Korrekturen an Abschnitten koennen nicht eingesetzt werden: Das Original hat ${original.parts.length} ` +
        `Abschnitte, die Uebersetzung ${translated.length}`,
    )
  }
  effective[MARKDOWN_KEY] = translated
    .map((part, i) => {
      const hit = resolved.byIndex.get(i)
      return hit ? hit.override.value.trimEnd() + trailingWhitespace(part) : part
    })
    .join('')
  return effective
}
