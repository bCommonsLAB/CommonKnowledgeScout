/**
 * Embedding-Dateien aus dem Index: Auswahl des Twins, Beleg des Twin-Stands,
 * Abgleich mit dem Twin-Ordner (pruefen und schreiben).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const repo = vi.hoisted(() => ({
  listeIndexDokumente: vi.fn(), ladeIndexVektoren: vi.fn(), ladeIndexMarkdown: vi.fn(), getShadowTwinsBySourceIds: vi.fn(),
}))
vi.mock('@/lib/repositories/index-dokumente-repo', () => ({
  listeIndexDokumente: repo.listeIndexDokumente, ladeIndexVektoren: repo.ladeIndexVektoren, ladeIndexMarkdown: repo.ladeIndexMarkdown,
}))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: repo.getShadowTwinsBySourceIds }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: (lib: { id: string }) => ({ libraryId: lib.id, sammlung: 'vektoren' }) }))
vi.mock('@/lib/storage/shadow-twin', () => ({ findShadowTwinFolder: vi.fn(async () => null) }))

import { embeddingModellDerLibrary, gleicheEmbeddingsAb, type EmbeddingProvider } from '@/lib/library/embedding-bestand'
import { baueEmbeddingDateiAusIndex, belegeTwinStand } from '@/lib/library/embeddings/aus-index'
import { leseEmbeddingDatei, twinFingerabdruck } from '@/lib/library/embeddings/format'
import { waehleIndexTwin } from '@/lib/library/index-twin'
import type { IndexVektor } from '@/lib/repositories/index-dokumente-repo'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { StorageItem } from '@/lib/storage/types'
import type { Library } from '@/types/library'

const TWIN = '---\ntitle: Vortrag\n---\nDer Text des Vortrags.'

function twinDoc(transformation: Record<string, Record<string, { markdown: string; updatedAt: string }>>, ordner: string | null = 'ordner-1'): ShadowTwinDocument {
  const mitZeit = Object.fromEntries(Object.entries(transformation).map(([v, s]) => [
    v, Object.fromEntries(Object.entries(s).map(([l, r]) => [l, { ...r, createdAt: r.updatedAt }])),
  ]))
  return {
    libraryId: 'lib-1', sourceId: 'q1', sourceName: 'vortrag.pdf', parentId: 'eltern', userEmail: 'owner@example.org',
    artifacts: { transformation: mitZeit }, filesystemSync: { enabled: true, shadowTwinFolderId: ordner },
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function vektor(aenderung: Partial<IndexVektor>): IndexVektor {
  return { kind: 'chunk', chunkIndex: 0, embedding: [0.5, 0.25], text: 'Text', startChar: null, endChar: null, page: null, headingContext: null, anhang: {}, ...aenderung }
}

/** Speicher im Arbeitsspeicher mit Bytes (das gemeinsame Double fuehrt nur Text). */
function ordnerDouble() {
  const dateien = new Map<string, { name: string; bytes: Uint8Array }>()
  let zaehler = 0
  const provider: EmbeddingProvider = {
    async listItemsById() {
      return [...dateien.entries()].map(([id, d]): StorageItem => ({
        id, parentId: 'ordner-1', type: 'file', metadata: { name: d.name, size: d.bytes.length, modifiedAt: new Date(), mimeType: 'application/octet-stream' },
      }))
    },
    async getBinary(id) {
      const d = dateien.get(id)
      if (!d) throw new Error('404 not found')
      return { blob: new Blob([d.bytes]), mimeType: 'application/octet-stream' }
    },
    async uploadFile(parentId, file) {
      const id = `datei-${++zaehler}`
      dateien.set(id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
      return { id, parentId, type: 'file', metadata: { name: file.name, size: file.size, modifiedAt: new Date(), mimeType: file.type } }
    },
    async deleteItem(id) { dateien.delete(id) },
  }
  return { provider, dateien }
}

const library = { id: 'lib-1', config: { chat: { embeddings: { embeddingModel: 'voyage-3-large', dimensions: 2 } } } } as unknown as Library

describe('waehleIndexTwin', () => {
  const zwei = twinDoc({ 'session-de': { de: { markdown: 'a', updatedAt: 't' } }, 'artikel-de': { de: { markdown: 'b', updatedAt: 't' } } })

  it('nimmt die genannte, sonst die einzige Transformation', () => {
    const genannt = waehleIndexTwin(zwei, { vorlage: 'artikel-de', sprache: 'de' })
    expect(genannt.eindeutig && genannt.twin.markdown).toBe('b')
    const einzige = waehleIndexTwin(twinDoc({ 'session-de': { de: { markdown: 'a', updatedAt: 't' } } }), { vorlage: null, sprache: null })
    expect(einzige.eindeutig && einzige.twin.vorlage).toBe('session-de')
  })

  it('raet nicht zwischen mehreren Transformationen', () => {
    const wahl = waehleIndexTwin(zwei, { vorlage: null, sprache: null })
    expect(wahl.eindeutig).toBe(false)
    expect(!wahl.eindeutig && wahl.grund).toMatch(/2 Transformationen/)
    expect(waehleIndexTwin(undefined, { vorlage: null, sprache: null }).eindeutig).toBe(false)
  })
})

describe('baueEmbeddingDateiAusIndex', () => {
  const basis = { anbieter: 'voyage', modell: 'voyage-3-large', dimension: 2, twin: { vorlage: 'session-de', sprache: 'de', markdown: TWIN } }

  it('ordnet Abschnitte, Kapitel und Dokument-Vektor und traegt Text und Herkunft', () => {
    const datei = baueEmbeddingDateiAusIndex({
      ...basis,
      vektoren: [
        vektor({ kind: 'meta', chunkIndex: null, text: null }),
        vektor({ chunkIndex: 1, text: 'Zwei', page: 4, anhang: { sourceType: 'anhang', anhangIndex: 0 } }),
        vektor({ chunkIndex: 0, text: 'Eins', startChar: 0, endChar: 4, headingContext: 'Einleitung' }),
      ],
    })
    expect(datei.kopf.abschnitte).toEqual([
      { id: '0', art: 'abschnitt', text: 'Eins', start: 0, ende: 4, ueberschrift: 'Einleitung' },
      { id: '1', art: 'abschnitt', text: 'Zwei', seite: 4, felder: { sourceType: 'anhang', anhangIndex: 0 } },
      { id: 'dokument', art: 'dokument' },
    ])
    expect(datei.kopf.twin).toEqual({ art: 'transformation', vorlage: 'session-de', sprache: 'de', fingerabdruck: twinFingerabdruck(TWIN) })
    expect(datei.kopf.zahlentyp).toBe('float16')
  })

  it('schreibt Kapitel-Vektoren (ohne chunkIndex) mit chapterId als Kennung, sortiert nach chapterOrder', () => {
    const kapitel = (chapterId: string, chapterOrder: number) => vektor({
      kind: 'chapterSummary', chunkIndex: null, text: `Kapitel ${chapterId}`,
      anhang: { chapterId, chapterTitle: `Titel ${chapterId}`, chapterOrder, startChunk: 0, endChunk: 2, keywords: ['a'] },
    })
    const datei = baueEmbeddingDateiAusIndex({ ...basis, vektoren: [kapitel('k2', 2), vektor({ chunkIndex: 0, text: 'Eins' }), kapitel('k1', 1)] })
    expect(datei.kopf.abschnitte.map((a) => a.id)).toEqual(['0', 'kapitel-k1', 'kapitel-k2'])
    expect(datei.kopf.abschnitte[1]).toEqual({
      id: 'kapitel-k1', art: 'kapitel', text: 'Kapitel k1',
      felder: { chapterId: 'k1', chapterTitle: 'Titel k1', chapterOrder: 1, startChunk: 0, endChunk: 2, keywords: ['a'] },
    })
    expect(() => baueEmbeddingDateiAusIndex({ ...basis, vektoren: [vektor({ kind: 'chapterSummary', chunkIndex: null })] })).toThrow(/ohne chapterId/)
  })

  it('schreibt nichts, wenn Dimension oder Art nicht passen', () => {
    expect(() => baueEmbeddingDateiAusIndex({ ...basis, vektoren: [vektor({ embedding: [1, 2, 3] })] })).toThrow(/Dimension 2/)
    expect(() => baueEmbeddingDateiAusIndex({ ...basis, vektoren: [vektor({ kind: 'sonstiges' })] })).toThrow(/Unbekannte Art/)
    expect(() => baueEmbeddingDateiAusIndex({ ...basis, vektoren: [] })).toThrow(/Keine Vektoren/)
  })
})

describe('belegeTwinStand', () => {
  const basis = { twinMarkdown: TWIN, twinUpdatedAt: '2026-03-02T00:00:00.000Z', upsertedAt: '2026-03-01T00:00:00.000Z', fingerabdruckVorhanden: null }

  it('belegt ueber Zeitstempel, Textvergleich oder eine vorhandene Datei — sonst gar nicht', async () => {
    expect(await belegeTwinStand({ ...basis, twinUpdatedAt: '2026-02-01T00:00:00.000Z', ladeIndexMarkdown: async () => null })).toBe('zeitstempel')
    expect(await belegeTwinStand({ ...basis, ladeIndexMarkdown: async () => 'Der Text des Vortrags.' })).toBe('textvergleich')
    expect(await belegeTwinStand({ ...basis, fingerabdruckVorhanden: twinFingerabdruck(TWIN), ladeIndexMarkdown: async () => null })).toBe('vorhandene-datei')
    expect(await belegeTwinStand({ ...basis, ladeIndexMarkdown: async () => 'Ein anderer Text.' })).toBeNull()
    expect(await belegeTwinStand({ ...basis, upsertedAt: null, ladeIndexMarkdown: async () => null })).toBeNull()
  })

  it('sieht ueber umgeschriebene Bildadressen hinweg, nicht ueber geaenderten Text', async () => {
    const twin = { ...basis, twinMarkdown: 'Bild: ![Folie](img-0.jpeg) Ende' }
    expect(await belegeTwinStand({ ...twin, ladeIndexMarkdown: async () => 'Bild: ![Folie](https://blob.example/x/img-0.jpeg) Ende' })).toBe('textvergleich')
    expect(await belegeTwinStand({ ...twin, ladeIndexMarkdown: async () => 'Bild: ![Folie neu](img-0.jpeg) Ende' })).toBeNull()
  })
})

describe('gleicheEmbeddingsAb', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repo.listeIndexDokumente.mockResolvedValue({
      dokumente: [{ fileId: 'q1', fileName: 'vortrag.pdf', upsertedAt: '2026-03-01T00:00:00.000Z', vorlage: null, sprache: null, publication: null }],
      weiterAb: null,
    })
    repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc({ 'session-de': { de: { markdown: TWIN, updatedAt: '2026-02-01T00:00:00.000Z' } } })]]))
    repo.ladeIndexVektoren.mockResolvedValue([vektor({ chunkIndex: 0 }), vektor({ chunkIndex: 1, embedding: [1, -1] })])
    repo.ladeIndexMarkdown.mockResolvedValue(null)
  })

  it('meldet im Prueflauf „fehlt" und schreibt nichts', async () => {
    const { provider, dateien } = ordnerDouble()
    const lauf = await gleicheEmbeddingsAb({ library, provider, schreiben: false, anzahl: 10 })
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'fehlt', beleg: 'zeitstempel', abschnitte: 2 })
    expect(lauf.geschrieben).toBe(0)
    expect(dateien.size).toBe(0)
  })

  it('schreibt die Datei in den Twin-Ordner; ein zweiter Lauf laesst sie liegen', async () => {
    const { provider, dateien } = ordnerDouble()
    const erster = await gleicheEmbeddingsAb({ library, provider, schreiben: true, anzahl: 10 })
    expect(erster.zeilen[0]).toMatchObject({ stand: 'fehlt', aktion: 'geschrieben' })
    const [datei] = [...dateien.values()]
    expect(datei.name).toBe('emb-voyage-voyage-3-large.bin')
    expect(leseEmbeddingDatei(datei.bytes).vektoren).toEqual([[0.5, 0.25], [1, -1]])
    const zweiter = await gleicheEmbeddingsAb({ library, provider, schreiben: true, anzahl: 10 })
    expect(zweiter.zeilen[0]).toMatchObject({ stand: 'aktuell' })
    expect(zweiter.geschrieben).toBe(0)
  })

  it('ersetzt die Datei nach einem neuen Ingest und laesst Saetze anderer Modelle liegen', async () => {
    const { provider, dateien } = ordnerDouble()
    dateien.set('fremd', { name: 'emb-ollama-bge-m3.bin', bytes: new Uint8Array([1, 2, 3]) })
    await gleicheEmbeddingsAb({ library, provider, schreiben: true, anzahl: 10 })
    repo.ladeIndexVektoren.mockResolvedValue([vektor({ chunkIndex: 0, embedding: [0.75, 0.25] })])
    const lauf = await gleicheEmbeddingsAb({ library, provider, schreiben: true, anzahl: 10 })
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'veraltet', aktion: 'ersetzt', beleg: 'vorhandene-datei' })
    expect([...dateien.values()].map((d) => d.name).sort()).toEqual(['emb-ollama-bge-m3.bin', 'emb-voyage-voyage-3-large.bin'])
  })

  it('schreibt nicht, wenn der Twin nach dem Einbetten geaendert wurde', async () => {
    repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc({ 'session-de': { de: { markdown: TWIN, updatedAt: '2026-04-01T00:00:00.000Z' } } })]]))
    const { provider, dateien } = ordnerDouble()
    const lauf = await gleicheEmbeddingsAb({ library, provider, schreiben: true, anzahl: 10 })
    expect(lauf.zeilen[0].stand).toBe('nicht-belegbar')
    expect(lauf.zeilen[0].grund).toMatch(/index_aktualisieren/)
    expect(dateien.size).toBe(0)
  })

  it('nennt fehlenden Twin-Ordner und falsche Dimension je Dokument, ohne den Lauf abzubrechen', async () => {
    repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc({ 'session-de': { de: { markdown: TWIN, updatedAt: '2026-02-01T00:00:00.000Z' } } }, null)]]))
    const ohneOrdner = await gleicheEmbeddingsAb({ library, provider: ordnerDouble().provider, schreiben: true, anzahl: 10 })
    expect(ohneOrdner.zeilen[0]).toMatchObject({ stand: 'nicht-belegbar', grund: expect.stringMatching(/Twin-Ordner fehlt/) })

    repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc({ 'session-de': { de: { markdown: TWIN, updatedAt: '2026-02-01T00:00:00.000Z' } } })]]))
    repo.ladeIndexVektoren.mockResolvedValue([vektor({ embedding: [1, 2, 3] })])
    const falsch = await gleicheEmbeddingsAb({ library, provider: ordnerDouble().provider, schreiben: true, anzahl: 10 })
    expect(falsch.zeilen[0]).toMatchObject({ stand: 'nicht-belegbar', grund: expect.stringMatching(/Dimension 2/) })
    expect(falsch.zaehler['nicht-belegbar']).toBe(1)
  })

  it('verweigert den Lauf, solange der Twin-Export offen ist oder der Anbieter unbekannt', async () => {
    const offen = { ...library, config: { ...library.config, shadowTwin: { persistToFilesystem: false } } } as unknown as Library
    await expect(gleicheEmbeddingsAb({ library: offen, provider: ordnerDouble().provider, schreiben: false, anzahl: 10 })).rejects.toThrow(/exportOffen/)
    expect(() => embeddingModellDerLibrary({ config: { chat: { embeddings: { embeddingModel: 'bge-m3', dimensions: 1024 } } } } as unknown as Library)).toThrow(/embeddingProvider/)
    expect(embeddingModellDerLibrary({ config: { chat: { embeddings: { embeddingModel: 'bge-m3', dimensions: 1024, embeddingProvider: 'ollama' } } } } as unknown as Library).dateiName).toBe('emb-ollama-bge-m3.bin')
  })
})
