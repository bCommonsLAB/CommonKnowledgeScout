/**
 * Contract-Test Index je Library (Welle P6): Aufbau aus dem Ordner und Ingest.
 * Dieselben Faelle ueber die Fassaden der Index-Repos, gegen MongoDB
 * (Attrappe) und PostgreSQL (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 *
 * Werte in den Vektoren sind in float32 exakt darstellbar; die SQL-Seite
 * speichert 4 Byte je Wert (§11.10), MongoDB 8 Byte.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'
import '../db/mongo-attrappe-p5'
import '../db/mongo-attrappe-p6'

import { deleteVectorsByFileId, getMetaByFileId, upsertVectorMeta, upsertVectors } from '@/lib/repositories/vector-repo'
import { countVectorAndMetaDocs, deleteAllIndexDocsOfLibrary, findChunksOfFiles, hasIndexDocs } from '@/lib/repositories/index-abschnitte-repo'
import { ladeIndexVektoren, listeIndexDokumente } from '@/lib/repositories/index-dokumente-repo'
import { ladeIndexStaende, vermerkeAufbau } from '@/lib/repositories/index-aufbau-vermerk'
import { rekeyVectorsFileId } from '@/lib/repositories/vector-rekey'
import type { Library } from '@/types/library'
import { vertragsTreiber } from './vertrag-treiber'

const ORT = { libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' }
const LIB = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: ORT.sammlung } } } } as unknown as Library
const DIM = 3
const NUTZER = 'anna@example.org'

async function ingestiere(fileId: string, titel: string, abschnitte: number): Promise<void> {
  await upsertVectorMeta(ORT, {
    libraryId: 'lib-1', user: NUTZER, fileId, fileName: `${fileId}.md`, title: titel,
    upsertedAt: '2026-12-01T10:00:00.000Z',
    docMetaJson: { title: titel, template: 'artikel-de', language: 'de', publication: { status: 'published' } },
  } as Parameters<typeof upsertVectorMeta>[1], DIM, LIB)
  await upsertVectors(ORT, Array.from({ length: abschnitte }, (_, i) => ({
    _id: `${fileId}-${i}`, kind: 'chunk' as const, libraryId: 'lib-1', user: NUTZER, fileId,
    chunkIndex: i, text: `${titel} Teil ${i}`, embedding: [0.5, i, -0.25],
  })), DIM, LIB)
}

describe.each(vertragsTreiber(['index_dokumente']))('Index Aufbau und Ingest: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('schreibt Meta-Dokument und Abschnitte; liest sie in Reihenfolge zurueck', async () => {
    expect(await hasIndexDocs(ORT)).toBe(false)
    await ingestiere('f2', 'Zwei', 2)
    await ingestiere('f1', 'Eins', 3)
    const meta = await getMetaByFileId(ORT, 'f1')
    expect(meta).toMatchObject({ _id: 'f1-meta', kind: 'meta', fileId: 'f1', title: 'Eins', docMetaJson: { language: 'de' } })
    expect(await getMetaByFileId(ORT, 'fehlt')).toBeNull()
    const abschnitte = await findChunksOfFiles(ORT, { user: NUTZER, fileIds: ['f1', 'f2'] }, { _id: 1, fileId: 1, chunkIndex: 1 })
    expect(abschnitte.map((a) => a._id)).toEqual(['f1-0', 'f1-1', 'f1-2', 'f2-0', 'f2-1'])
    expect(await countVectorAndMetaDocs(ORT)).toEqual({ vectorCount: 5, metaCount: 2 })
    expect(await hasIndexDocs(ORT)).toBe(true)
  })

  it('ein zweiter Ingest ersetzt die genannten Felder und laesst andere stehen', async () => {
    await ingestiere('f1', 'Eins', 1)
    await vermerkeAufbau(ORT, 'f1', { verzeichnisAufbau: 'abc', upsertedAt: null })
    await ingestiere('f1', 'Eins neu', 1)
    expect(await getMetaByFileId(ORT, 'f1')).toMatchObject({ title: 'Eins neu', verzeichnisAufbau: 'abc' })
    expect(await countVectorAndMetaDocs(ORT)).toEqual({ vectorCount: 1, metaCount: 1 })
  })

  it('liest die Vektoren einer Quelle unveraendert zurueck', async () => {
    await ingestiere('f1', 'Eins', 2)
    const vektoren = await ladeIndexVektoren(ORT, 'f1')
    const abschnitte = vektoren.filter((v) => v.kind === 'chunk').sort((a, b) => (a.chunkIndex ?? 0) - (b.chunkIndex ?? 0))
    expect(abschnitte.map((v) => v.embedding)).toEqual([[0.5, 0, -0.25], [0.5, 1, -0.25]])
    expect(abschnitte[1]).toMatchObject({ text: 'Eins Teil 1', chunkIndex: 1 })
  })

  it('listet Meta-Dokumente seitenweise nach fileId', async () => {
    for (const id of ['c', 'a', 'b']) await ingestiere(id, id.toUpperCase(), 0)
    const erste = await listeIndexDokumente({ ort: ORT, anzahl: 2 })
    expect(erste.dokumente.map((d) => d.fileId)).toEqual(['a', 'b'])
    expect(erste.weiterAb).toBe('b')
    expect(erste.dokumente[0]).toEqual({
      fileId: 'a', fileName: 'a.md', upsertedAt: '2026-12-01T10:00:00.000Z',
      vorlage: 'artikel-de', sprache: 'de', publication: { status: 'published' },
    })
    const zweite = await listeIndexDokumente({ ort: ORT, ab: 'b', anzahl: 2 })
    expect(zweite).toMatchObject({ dokumente: [{ fileId: 'c' }], weiterAb: null })
    const auswahl = await listeIndexDokumente({ ort: ORT, fileIds: ['c', 'x'], anzahl: 5 })
    expect(auswahl.dokumente.map((d) => d.fileId)).toEqual(['c'])
  })

  it('vermerkt den Aufbau aus dem Ordner; ohne Meta-Dokument ist das ein Fehler', async () => {
    await ingestiere('f1', 'Eins', 1)
    await vermerkeAufbau(ORT, 'f1', { verzeichnisAufbau: 'fp-1', upsertedAt: '2026-11-30T08:00:00.000Z' })
    const staende = await ladeIndexStaende(ORT, ['f1', 'f2'])
    expect([...staende.entries()]).toEqual([['f1', { imIndex: true, verzeichnisAufbau: 'fp-1' }]])
    expect((await findChunksOfFiles(ORT, { user: NUTZER, fileIds: ['f1'] }, { upsertedAt: 1 }))[0].upsertedAt).toBe('2026-11-30T08:00:00.000Z')
    await expect(vermerkeAufbau(ORT, 'f2', { verzeichnisAufbau: 'x', upsertedAt: null })).rejects.toThrow(/Kein Meta-Dokument fuer f2/)
  })

  it('schreibt eine Quelle auf eine neue fileId um und loescht Quellen', async () => {
    await ingestiere('alt', 'Alt', 2)
    await ingestiere('x', 'X', 1)
    expect(await rekeyVectorsFileId(ORT, 'alt', 'neu')).toEqual({ umgeschrieben: 3 })
    expect(await getMetaByFileId(ORT, 'alt')).toBeNull()
    expect(await getMetaByFileId(ORT, 'neu')).toMatchObject({ fileId: 'neu', title: 'Alt' })
    await expect(rekeyVectorsFileId(ORT, 'neu', 'x')).rejects.toThrow(/schon ein Eintrag/)
    await deleteVectorsByFileId(ORT, 'neu')
    expect(await countVectorAndMetaDocs(ORT)).toEqual({ vectorCount: 1, metaCount: 1 })
    await deleteAllIndexDocsOfLibrary(ORT)
    expect(await hasIndexDocs(ORT)).toBe(false)
  })
})
