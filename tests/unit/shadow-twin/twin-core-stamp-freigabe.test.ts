/**
 * E16/F1: Der Schreibstempel traegt die Freigabe aus dem Auftrag ins
 * Frontmatter von Transkript und Transformation.
 */
import { describe, it, expect } from 'vitest'
import { stampTwinCoreFrontmatter } from '@/lib/shadow-twin/twin-core-stamp'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'

const basis = { sourceFileName: 'bericht.pdf', targetLanguage: 'de', generatedBy: 'knowledgescout/pipeline' }

describe('stampTwinCoreFrontmatter — freigabe', () => {
  it('schreibt die Freigabe ins Transkript, Body bleibt', () => {
    const out = stampTwinCoreFrontmatter('Seite 1', { ...basis, kind: 'transcript', freigabe: 'oeffentlich' })
    const { meta, body } = parseFrontmatter(out)
    expect(meta.freigabe).toBe('oeffentlich')
    expect(body.trim()).toBe('Seite 1')
  })

  it('schreibt sie auch in die Transformation', () => {
    const out = stampTwinCoreFrontmatter('---\ntitle: X\n---\nText', {
      ...basis,
      kind: 'transformation',
      templateName: 'artikel-de',
      freigabe: 'intern',
    })
    expect(parseFrontmatter(out).meta.freigabe).toBe('intern')
  })

  it('ohne Freigabe im Auftrag bleibt ein vorhandenes Feld stehen und fehlendes fehlt weiter', () => {
    const mit = stampTwinCoreFrontmatter('---\nfreigabe: oeffentlich\n---\nText', { ...basis, kind: 'transcript' })
    expect(parseFrontmatter(mit).meta.freigabe).toBe('oeffentlich')
    const ohne = stampTwinCoreFrontmatter('Text', { ...basis, kind: 'transcript' })
    expect(parseFrontmatter(ohne).meta.freigabe).toBeUndefined()
  })

  it('der Wert des Auftrags gewinnt gegen einen Wert aus dem Text des Secretary', () => {
    const out = stampTwinCoreFrontmatter('---\nfreigabe: intern\n---\nText', {
      ...basis,
      kind: 'transcript',
      freigabe: 'oeffentlich',
    })
    expect(parseFrontmatter(out).meta.freigabe).toBe('oeffentlich')
  })
})
