/**
 * Kapitel-Vektoren aus der Embedding-Datei: dieselbe Form, die `upsert-file` schrieb.
 */
import { describe, expect, it } from 'vitest'
import { baueKapitelVektoren } from '@/lib/ingestion/kapitel-vektoren'

describe('baueKapitelVektoren', () => {
  it('legt je Kapitel einen chapterSummary-Vektor mit stabiler _id an', () => {
    const vektoren = baueKapitelVektoren({
      kapitel: [{ chapterId: 'k1', text: 'Zusammenfassung', embedding: [1, 0], felder: { chapterTitle: 'Eins', chapterOrder: 1, keywords: ['a'] } }],
      fileId: 'q1', fileName: 'vortrag.pdf', libraryId: 'lib-1', userEmail: 'o@x', jetzt: new Date('2026-12-05T00:00:00.000Z'),
    })
    expect(vektoren).toEqual([{
      _id: 'q1-chap-k1', kind: 'chapterSummary', libraryId: 'lib-1', user: 'o@x', fileId: 'q1', fileName: 'vortrag.pdf',
      chapterId: 'k1', chapterTitle: 'Eins', chapterOrder: 1, keywords: ['a'], text: 'Zusammenfassung', embedding: [1, 0],
      upsertedAt: '2026-12-05T00:00:00.000Z',
    }])
  })

  it('Angaben aus der Datei ueberschreiben Kennung und Art nicht', () => {
    const [v] = baueKapitelVektoren({
      kapitel: [{ chapterId: 'k1', text: 't', embedding: [1], felder: { kind: 'chunk', _id: 'x', fileId: 'fremd' } }],
      fileId: 'q1', fileName: 'f', libraryId: 'l', userEmail: 'u',
    })
    expect(v).toMatchObject({ _id: 'q1-chap-k1', kind: 'chapterSummary', fileId: 'q1' })
  })
})
