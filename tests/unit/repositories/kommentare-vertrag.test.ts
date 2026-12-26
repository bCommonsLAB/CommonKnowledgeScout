/**
 * Contract-Test `source_comments` (Welle P3): dieselben Faelle ueber die
 * Fassade `source-comments-repo`, gegen MongoDB (Attrappe) und PostgreSQL
 * (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'

import {
  SourceCommentForbiddenError, SourceCommentNotFoundError, createComment, getCommentById,
  getCommentCountsForLibrary, listCommentsByFileId, softDeleteComment, updateComment,
} from '@/lib/repositories/source-comments-repo'
import { vertragsTreiber } from './vertrag-treiber'

const ANNA = 'anna@example.org'
const BERND = 'bernd@example.org'

describe.each(vertragsTreiber(['source_comments']))('source_comments: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('legt an, liest zurueck und listet je Quelle, aelteste zuerst', async () => {
    const erster = await createComment('lib-1', 'f1', 'Anna@Example.org', '  Erste Notiz ')
    expect(erster).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/), libraryId: 'lib-1', fileId: 'f1', authorEmail: ANNA,
      body: 'Erste Notiz', revisions: [], createdAt: expect.any(Date),
      editedAt: undefined, deletedAt: undefined, deletedBy: undefined,
    })
    await new Promise((r) => setTimeout(r, 5))
    const zweiter = await createComment('lib-1', 'f1', BERND, 'Zweite')
    await createComment('lib-1', 'f2', BERND, 'Andere Quelle')
    expect(await getCommentById(erster.id)).toEqual(erster)
    expect((await listCommentsByFileId('lib-1', 'f1')).map((k) => k.id)).toEqual([erster.id, zweiter.id])
    expect((await listCommentsByFileId('lib-1', 'f1', { onlyAuthorEmail: 'BERND@example.org' })).map((k) => k.id)).toEqual([zweiter.id])
  })

  it('kennt ungueltige und unbekannte Kennungen nicht', async () => {
    expect(await getCommentById('kein-hex')).toBeNull()
    expect(await getCommentById('0123456789abcdef01234567')).toBeNull()
    await expect(updateComment('lib-1', 'kein-hex', ANNA, 'x')).rejects.toBeInstanceOf(SourceCommentNotFoundError)
    await expect(softDeleteComment('lib-1', '0123456789abcdef01234567', ANNA, false)).rejects.toBeInstanceOf(SourceCommentNotFoundError)
  })

  it('aendert nur durch den Autor und legt die alte Fassung vorne in revisions ab', async () => {
    const k = await createComment('lib-1', 'f1', ANNA, 'Fassung 1')
    await expect(updateComment('lib-1', k.id, BERND, 'fremd')).rejects.toBeInstanceOf(SourceCommentForbiddenError)
    expect(await updateComment('lib-1', k.id, ANNA, ' Fassung 1 ')).toEqual(k)
    await updateComment('lib-1', k.id, ANNA, 'Fassung 2')
    const neu = await updateComment('lib-1', k.id, 'Anna@example.org', 'Fassung 3')
    expect(neu.body).toBe('Fassung 3')
    expect(neu.editedAt).toBeInstanceOf(Date)
    expect(neu.revisions.map((r) => r.body)).toEqual(['Fassung 2', 'Fassung 1'])
    expect(neu.revisions[0]).toEqual({ body: 'Fassung 2', editedAt: expect.any(Date), editorEmail: ANNA })
    expect(await getCommentById(k.id)).toEqual(neu)
  })

  it('findet den Kommentar nur ueber seine eigene Library, auch fuer Autor und Moderation', async () => {
    const k = await createComment('lib-1', 'f1', ANNA, 'bleibt')
    await expect(updateComment('lib-2', k.id, ANNA, 'neu')).rejects.toBeInstanceOf(SourceCommentNotFoundError)
    await expect(softDeleteComment('lib-2', k.id, ANNA, false)).rejects.toBeInstanceOf(SourceCommentNotFoundError)
    await expect(softDeleteComment('lib-2', k.id, BERND, true)).rejects.toBeInstanceOf(SourceCommentNotFoundError)
    expect(await getCommentById(k.id)).toEqual(k)
  })

  it('loescht weich (Autor oder Moderation) und zaehlt nur nicht geloeschte', async () => {
    const a = await createComment('lib-1', 'f1', ANNA, 'eins')
    await createComment('lib-1', 'f1', BERND, 'zwei')
    const c = await createComment('lib-1', 'f2', BERND, 'drei')
    await createComment('lib-2', 'f1', ANNA, 'andere Library')
    await expect(softDeleteComment('lib-1', a.id, BERND, false)).rejects.toBeInstanceOf(SourceCommentForbiddenError)
    const geloescht = await softDeleteComment('lib-1', a.id, BERND, true)
    expect(geloescht).toMatchObject({ id: a.id, deletedBy: BERND, deletedAt: expect.any(Date) })
    expect(await softDeleteComment('lib-1', a.id, ANNA, false)).toEqual(geloescht)
    await expect(updateComment('lib-1', a.id, ANNA, 'neu')).rejects.toBeInstanceOf(SourceCommentForbiddenError)
    expect(await listCommentsByFileId('lib-1', 'f1')).toHaveLength(2)

    expect(await getCommentCountsForLibrary('lib-1', ['f1', 'f2', 'f3'])).toEqual({ f1: 1, f2: 1, f3: 0 })
    expect(await getCommentCountsForLibrary('lib-1', ['f1', 'f2'], { onlyAuthorEmail: ANNA })).toEqual({ f1: 0, f2: 0 })
    expect(await getCommentCountsForLibrary('lib-1', [])).toEqual({})
    expect(c.fileId).toBe('f2')
  })
})
