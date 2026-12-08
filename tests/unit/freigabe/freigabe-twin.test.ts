/**
 * Freigabe aus dem Twin-Dokument lesen und lockerere Dateien auflisten (E16, F1).
 */
import { describe, expect, it } from 'vitest'
import { dateienLockererAls, freigabeAusTwinDokument } from '@/lib/freigabe/freigabe-twin'
import type { ShadowTwinArtifactRecord, ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

function record(frontmatter: Record<string, unknown>): ShadowTwinArtifactRecord {
  return { markdown: '---\n---\nText', frontmatter, createdAt: '2026-12-08', updatedAt: '2026-12-08' }
}

function doc(name: string, artifacts: ShadowTwinDocument['artifacts']): ShadowTwinDocument {
  return {
    libraryId: 'lib', sourceId: `id-${name}`, sourceName: name, parentId: 'root', userEmail: 'a@b.c', artifacts,
    createdAt: '2026-12-08', updatedAt: '2026-12-08',
  }
}

describe('freigabeAusTwinDokument', () => {
  it('ohne Twin: null (der erste Twin setzt den Wert)', () => {
    expect(freigabeAusTwinDokument(null)).toBeNull()
    expect(freigabeAusTwinDokument(doc('a.pdf', {}))).toBeNull()
  })

  it('liest das Transkript', () => {
    const d = doc('a.pdf', { transcript: record({ freigabe: 'intern' }) })
    expect(freigabeAusTwinDokument(d)).toEqual({ freigabe: 'intern', ausBestandsregel: false })
  })

  it('ohne Feld greift die Bestandsregel', () => {
    const d = doc('a.pdf', { transcript: record({ type: 'transcript' }) })
    expect(freigabeAusTwinDokument(d)).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: true })
  })

  it('ohne Transkript gilt die Transformation (Bild, Markdown)', () => {
    const d = doc('b.md', { transformation: { artikel: { de: record({ freigabe: 'oeffentlich' }) } } })
    expect(freigabeAusTwinDokument(d)).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: false })
  })

  it('liest Frontmatter aus dem Markdown, wenn der Record keines gespeichert hat', () => {
    const d = doc('a.pdf', {
      transcript: { markdown: '---\nfreigabe: intern\n---\nText', createdAt: 'x', updatedAt: 'x' },
    })
    expect(freigabeAusTwinDokument(d)?.freigabe).toBe('intern')
  })

  it('Widerspruch zwischen Twins ist ein Fehler', () => {
    const d = doc('a.pdf', {
      transcript: record({ freigabe: 'intern' }),
      transformation: { artikel: { de: record({ freigabe: 'oeffentlich' }) } },
    })
    expect(() => freigabeAusTwinDokument(d)).toThrow(/Widersprüchliche/)
  })

  it('unbekannter Wert ist ein Fehler', () => {
    expect(() => freigabeAusTwinDokument(doc('a.pdf', { transcript: record({ freigabe: 'geheim' }) }))).toThrow(
      /Transkript von „a\.pdf“/,
    )
  })
})

describe('dateienLockererAls', () => {
  const docs = [
    doc('z.pdf', { transcript: record({ freigabe: 'oeffentlich' }) }),
    doc('a.pdf', { transcript: record({}) }),
    doc('i.pdf', { transcript: record({ freigabe: 'intern' }) }),
    doc('x.pdf', { transcript: record({ freigabe: 'kaputt' }) }),
    doc('leer.pdf', {}),
  ]

  it('Mindest intern: listet oeffentliche und Bestand, sortiert; unlesbare getrennt', () => {
    const { lockerer, unlesbar } = dateienLockererAls(docs, 'intern')
    expect(lockerer.map((d) => [d.sourceName, d.ausBestandsregel])).toEqual([
      ['a.pdf', true],
      ['z.pdf', false],
    ])
    expect(unlesbar.map((u) => u.sourceName)).toEqual(['x.pdf'])
  })

  it('Mindest oeffentlich: nichts ist lockerer', () => {
    expect(dateienLockererAls(docs, 'oeffentlich').lockerer).toEqual([])
  })
})
