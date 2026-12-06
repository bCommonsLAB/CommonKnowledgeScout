/**
 * Stufe 2 (ADR 0015): Was der Ordner ueber ein Dokument im Index sagt, und
 * wie aus der Embedding-Datei die Einbettung fuer den Ingest wird.
 */
import { describe, expect, it } from 'vitest'
import { befundeDokument } from '@/lib/library/aufbau-dokument'
import type { EmbeddingModell } from '@/lib/library/embedding-bestand'
import { serialisiereEmbeddingDatei, twinFingerabdruck, type EmbeddingDatei } from '@/lib/library/embeddings/format'
import { EinbettungNichtUebernehmbar, einbettungAusDatei } from '@/lib/ingestion/vorberechnete-einbettung'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { generateShadowTwinFolderNameVariants } from '@/lib/storage/shadow-twin'
import type { StorageItem } from '@/lib/storage/types'

const MODELL: EmbeddingModell = { anbieter: 'voyage', anbieterHerkunft: 'tabelle', modell: 'voyage-3-large', dimension: 2, dateiName: 'emb-voyage-voyage-3-large.bin' } as EmbeddingModell
const TWIN_NAME = 'vortrag.session-de.de.md'

function twin(meta: string): string {
  return `---\ntitle: Vortrag\n${meta}---\nDer Text des Vortrags.`
}

function embDatei(markdown: string, aenderung: Partial<EmbeddingDatei['kopf']> = {}): EmbeddingDatei {
  return {
    kopf: {
      format: 'knowledgescout.embeddings', formatVersion: 1, geschriebenAm: '2026-12-05T00:00:00.000Z',
      anbieter: 'voyage', modell: 'voyage-3-large', dimension: 2, zahlentyp: 'float16',
      twin: { art: 'transformation', vorlage: 'session-de', sprache: 'de', fingerabdruck: twinFingerabdruck(markdown) },
      abschnitte: [
        { id: '0', art: 'abschnitt', text: 'Der Text', start: 0, ende: 8, seite: 3, ueberschrift: 'Einleitung', felder: { anhang: 'x' } },
        { id: 'dokument', art: 'dokument' },
      ],
      ...aenderung,
    },
    vektoren: [[0.5, 0.25], [1, 0]],
  } as EmbeddingDatei
}

function doc(): ShadowTwinDocument {
  const r = { markdown: 'db', createdAt: 't', updatedAt: 't' }
  return {
    libraryId: 'lib-1', sourceId: 'q1', sourceName: 'vortrag.pdf', parentId: 'eltern', userEmail: 'o@x',
    artifacts: { transformation: { 'session-de': { de: r } } }, createdAt: 't', updatedAt: 't',
  }
}

function speicher(dateien: Record<string, string | Uint8Array>) {
  const ordner: StorageItem = { id: 'ordner', parentId: 'eltern', type: 'folder', metadata: { name: generateShadowTwinFolderNameVariants('vortrag.pdf')[0], size: 0, modifiedAt: new Date(), mimeType: '' } }
  const items = Object.keys(dateien).map((name): StorageItem => ({ id: name, parentId: 'ordner', type: 'file', metadata: { name, size: 1, modifiedAt: new Date(), mimeType: '' } }))
  return {
    eltern: [ordner],
    provider: {
      listItemsById: async () => items,
      getBinary: async (id: string) => ({ blob: new Blob([dateien[id]]), mimeType: '' }),
    },
  }
}

async function befund(dateien: Record<string, string | Uint8Array>, indexStand?: { imIndex: boolean; verzeichnisAufbau: string | null }) {
  const { eltern, provider } = speicher(dateien)
  return befundeDokument({ doc: doc(), eltern, provider, modell: MODELL, indexStand })
}

describe('einbettungAusDatei', () => {
  it('macht aus Abschnitten Chunks und aus dem Dokument-Eintrag den Dokument-Vektor', () => {
    const e = einbettungAusDatei(embDatei('x'), 'emb.bin')
    expect(e.chunks).toEqual([{ text: 'Der Text', index: 0, embedding: [0.5, 0.25], headingContext: 'Einleitung', startChar: 0, endChar: 8, metadata: { anhang: 'x', page: 3 } }])
    expect(e.dokumentVektor).toEqual([1, 0])
    expect(e).toMatchObject({ modell: 'voyage-3-large', dimension: 2 })
  })

  it('gibt Kapitel-Vektoren gesondert zurueck, mit ihren Angaben', () => {
    const datei = embDatei('x', { abschnitte: [
      { id: '0', art: 'abschnitt', text: 'Der Text' },
      { id: 'kapitel-k1', art: 'kapitel', text: 'Zusammenfassung', felder: { chapterId: 'k1', chapterTitle: 'Eins', chapterOrder: 1 } },
    ] })
    const e = einbettungAusDatei({ ...datei, vektoren: [[0.5, 0.25], [1, 0]] }, 'e')
    expect(e.chunks).toHaveLength(1)
    expect(e.kapitel).toEqual([{ chapterId: 'k1', text: 'Zusammenfassung', embedding: [1, 0], felder: { chapterTitle: 'Eins', chapterOrder: 1 } }])
    expect(einbettungAusDatei(embDatei('x'), 'e').kapitel).toEqual([])
  })

  it('weist Kapitel ohne passende chapterId und Dateien ohne Abschnitt ab', () => {
    const kapitel = embDatei('x', { abschnitte: [{ id: '0', art: 'abschnitt', text: 't' }, { id: 'kapitel-k1', art: 'kapitel', text: 't', felder: { chapterId: 'k2' } }] })
    expect(() => einbettungAusDatei({ ...kapitel, vektoren: [[1, 0], [1, 0]] }, 'e')).toThrow(EinbettungNichtUebernehmbar)
    const leer = embDatei('x', { abschnitte: [{ id: 'dokument', art: 'dokument' }] })
    expect(() => einbettungAusDatei({ ...leer, vektoren: [[1, 0]] }, 'e')).toThrow(/keinen Textabschnitt/)
  })
})

describe('befundeDokument', () => {
  const md = twin('indexed: true\nindexed_at: 2026-03-01T00:00:00.000Z\npublication_status: published\npublished_at: 2026-03-02T00:00:00.000Z\n')

  it('plant den Aufbau mit Veroeffentlichung und indexed_at aus dem Frontmatter', async () => {
    const b = await befund({ [TWIN_NAME]: md, [MODELL.dateiName]: serialisiereEmbeddingDatei(embDatei(md)) })
    expect(b.stand).toBe('aufzubauen')
    expect(b.plan).toMatchObject({
      vorlage: 'session-de', sprache: 'de', twinOrdnerId: 'ordner', indexedAt: '2026-03-01T00:00:00.000Z',
      publication: { status: 'published', publishedAt: '2026-03-02T00:00:00.000Z' },
    })
    expect(b.plan?.einbettung.chunks).toHaveLength(1)
  })

  it('ist aktuell, wenn der Vermerk am Index den Dateistand nennt', async () => {
    const dateien = { [TWIN_NAME]: md, [MODELL.dateiName]: serialisiereEmbeddingDatei(embDatei(md)) }
    const plan = (await befund(dateien)).plan
    expect((await befund(dateien, { imIndex: true, verzeichnisAufbau: plan?.dateiStand ?? null })).stand).toBe('aktuell')
  })

  it('weicht nicht auf das Embedding eines anderen Modells aus', async () => {
    const b = await befund({ [TWIN_NAME]: md, 'emb-openai-text-embedding-3-small.bin': new Uint8Array([1]) })
    expect(b).toMatchObject({ stand: 'embedding-fehlt', grund: expect.stringMatching(/kein Ausweichen/) })
  })

  it('meldet eine nach dem Einbetten geaenderte Twin-Datei als veraltet', async () => {
    const b = await befund({ [TWIN_NAME]: md, [MODELL.dateiName]: serialisiereEmbeddingDatei(embDatei('anderer Text')) })
    expect(b.stand).toBe('embedding-veraltet')
  })

  it('nimmt heraus, was die Datei mit indexed: false vermerkt und der Index noch fuehrt', async () => {
    expect((await befund({ [TWIN_NAME]: twin('indexed: false\n') }, { imIndex: true, verzeichnisAufbau: null })).stand).toBe('herauszunehmen')
    expect((await befund({ [TWIN_NAME]: twin('indexed: false\n') })).stand).toBe('nicht-im-index')
  })

  it('raet nicht bei einem unbekannten publication_status', async () => {
    const kaputt = twin('indexed: true\npublication_status: irgendwas\n')
    await expect(befund({ [TWIN_NAME]: kaputt, [MODELL.dateiName]: serialisiereEmbeddingDatei(embDatei(kaputt)) })).rejects.toThrow(/publication_status/)
  })
})
