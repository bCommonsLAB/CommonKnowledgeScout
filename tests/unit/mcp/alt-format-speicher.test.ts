/**
 * Alt-Format im Speicher (Befund 12.12.2026): Quellen der alten Pipeline haben
 * keinen Twin in MongoDB, im Speicher nur `{base}.{lang}.md` mit Frontmatter.
 * Das Extract-Gate las das als Transkript und uebersprang die Texterkennung.
 */
import { describe, expect, it } from 'vitest'
import { istAlteTransformationsDatei } from '@/lib/mcp/alt-format-speicher'
import { entscheideErzwingen } from '@/lib/mcp/alt-format-erkennung'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

const TRANSFORMATION = '---\ntitle: "Ein Buch"\nsummary: "…"\n---\n\n## Inhalt\n'
const GESTEMPELT = '---\ntype: transcript\n---\n\n--- Seite 1 ---\nText\n'
const NACKT = '--- Seite 1 ---\nText\n'

describe('istAlteTransformationsDatei', () => {
  it('erkennt den Legacy-Namen mit Transformations-Frontmatter', () => {
    expect(istAlteTransformationsDatei({ dateiName: 'Buch.de.md', markdown: TRANSFORMATION, quellName: 'Buch.pdf' })).toBe(true)
  })

  it('laesst echte Transkripte stehen: ohne Frontmatter, gestempelt oder unter dem kanonischen Namen', () => {
    expect(istAlteTransformationsDatei({ dateiName: 'Buch.de.md', markdown: NACKT, quellName: 'Buch.pdf' })).toBe(false)
    expect(istAlteTransformationsDatei({ dateiName: 'Buch.de.md', markdown: GESTEMPELT, quellName: 'Buch.pdf' })).toBe(false)
    expect(istAlteTransformationsDatei({ dateiName: 'Buch.md', markdown: TRANSFORMATION, quellName: 'Buch.pdf' })).toBe(false)
  })
})

describe('entscheideErzwingen mit Speicher-Befund', () => {
  const mitTranskript = {
    libraryId: 'lib', sourceId: 's1', sourceName: 'Buch.pdf', parentId: 'p', userEmail: 'a@b.c',
    artifacts: { transcript: { de: { markdown: NACKT, createdAt: 'x', updatedAt: 'x' } } },
    createdAt: 'x', updatedAt: 'x',
  } as unknown as ShadowTwinDocument

  it('erzwingt ohne Twin in MongoDB, wenn im Speicher nur die alte Transformation liegt', () => {
    expect(entscheideErzwingen({ angefordert: undefined, doc: null, altFormatImSpeicher: true }))
      .toEqual({ erzwingen: true, grund: 'alt_format_erkannt' })
  })

  it('erzwingt nicht, wenn MongoDB schon ein Transkript hat oder der Mensch ablehnt', () => {
    expect(entscheideErzwingen({ angefordert: undefined, doc: mitTranskript, altFormatImSpeicher: true }).erzwingen).toBe(false)
    expect(entscheideErzwingen({ angefordert: false, doc: null, altFormatImSpeicher: true }).grund).toBe('abgelehnt')
    expect(entscheideErzwingen({ angefordert: undefined, doc: null, altFormatImSpeicher: false }).grund).toBe('nicht_noetig')
  })
})
