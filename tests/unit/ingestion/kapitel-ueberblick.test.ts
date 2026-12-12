/**
 * Ueberblicksebene (12.12.2026): Markierung `overview` je Kapitel, gemeinsame
 * Auswahl in @ks/contracts, Uebernahme ins Meta-Dokument, Dokumentvektor.
 */
import { describe, expect, it } from 'vitest'
import { ueberblicksKapitel, type DocMeta } from '@ks/contracts'
import { kapitelGliederung } from '@/lib/ingestion/kapitel-gliederung'
import { buildDocumentTextForEmbedding } from '@/lib/ingestion/document-text-builder'

describe('ueberblicksKapitel', () => {
  it('nimmt nur markierte Eintraege, wenn markiert wurde', () => {
    const k = [{ title: 'A', overview: true }, { title: 'A.1', overview: false }, { title: 'B', overview: true }]
    expect(ueberblicksKapitel(k).map((x) => x.title)).toEqual(['A', 'B'])
  })
  it('ohne Markierung (aeltere Dokumente) alle, wie bisher', () => {
    const k: Array<{ title: string; overview?: boolean }> = [{ title: 'A' }, { title: 'B' }]
    expect(ueberblicksKapitel(k)).toEqual(k)
  })
})

describe('kapitelGliederung', () => {
  it('uebernimmt Ebene, Seiten, Schlagwoerter und Markierung mit richtigem Typ', () => {
    expect(kapitelGliederung({ title: 'A', level: 2, startPage: 27, endPage: 36, pageCount: 10, keywords: ['x', ''], overview: false }))
      .toEqual({ level: 2, startPage: 27, endPage: 36, pageCount: 10, keywords: ['x'], overview: false })
  })
  it('laesst fehlende Felder weg und ersetzt falsche Typen nicht', () => {
    expect(kapitelGliederung({ title: 'A', level: 'zwei', overview: 'ja' })).toEqual({})
  })
})

describe('Dokumentvektor', () => {
  it('nimmt nur die Kapitel des Ueberblicks', () => {
    const text = buildDocumentTextForEmbedding({
      title: 'Buch',
      chapters: [
        { title: 'Kapitel I', summary: 'Grundlagen.', overview: true },
        { title: 'Beitrag', summary: 'Detail.', overview: false },
        { title: 'Kapitel II', summary: 'Praxis.', overview: true },
      ],
    }, {} as DocMeta)
    expect(text).toContain('Kapitel I: Grundlagen.')
    expect(text).toContain('Kapitel II: Praxis.')
    expect(text).not.toContain('Beitrag')
  })
})
