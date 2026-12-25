/**
 * Contract-Test Twin-Index (Welle P5): Umbenennen/Verschieben einer Familie,
 * Transkript-Korrektur (Abschnitte), Sammeldateien, Suche, Uebergabe und
 * Sitzungs-Sichten — ueber die Fassaden gegen MongoDB (Attrappe) und PostgreSQL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../db/mongo-attrappe-p5'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { updateShadowTwinSourceLocation } from '@/lib/repositories/shadow-twin-location'
import { getShadowTwinsBySourceIds, upsertShadowTwinArtifact } from '@/lib/repositories/shadow-twin-repo'
import { findeSammeldateienMitQuelle, setzeSammeldateiQuellen } from '@/lib/repositories/shadow-twin-sammeldatei'
import { findeQuellKandidaten } from '@/lib/repositories/shadow-twin-suche'
import { findeTransformationenNachVorlage, setzeQuellFrontmatter } from '@/lib/repositories/shadow-twin-transformationen'
import { legeTwinInZielAn } from '@/lib/repositories/shadow-twin-uebergabe'
import {
  deleteTranscriptSegments, getTranscriptSegments, rekeyTranscriptSegments, saveTranscriptSegments, updateTranscriptSegmentTexts,
  type SaveTranscriptSegmentsArgs,
} from '@/lib/repositories/transcript-segments-repo'
import type { TranscriptSegment, TranslatedChunk } from '@/lib/transkript-verlaesslichkeit/segmente'
import { BESITZER, LIB, TABELLEN, kopf, md, ohneId, transformation, transkript, uhr } from './shadow-twins-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

async function twin(sourceId: string, libraryId = LIB) {
  return ohneId((await getShadowTwinsBySourceIds({ libraryId, sourceIds: [sourceId] })).get(sourceId) ?? null)
}

const satz = (start: number, end: number, text: string): TranscriptSegment => ({
  start, end, text, speaker: null, avgLogprob: null, minLogprob: null, compressionRatio: null, noSpeechProb: null,
  qualitySource: null, language: null, languages: [], textLanguage: null, textLanguageProb: null, timeSource: null,
})
const SEGMENTE = [satz(0, 2.5, 'Guten Tag.'), satz(2.5, 4, 'Wilkommen.')]
const STUECK: TranslatedChunk = { index: 1, start: 0, end: 4, sourceLanguage: 'de', targetLanguage: 'en' }
const lauf = (sourceId: string, segments = SEGMENTE): SaveTranscriptSegmentsArgs => ({
  libraryId: LIB, sourceId, targetLanguage: 'de', jobId: 'job-1', llmModel: null, dataLanguage: 'de', segments, translatedChunks: null,
})

describe.each(vertragsTreiber(TABELLEN))('Twin-Index, Umzug und Korrektur: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => { vi.useRealTimers(); return treiber.schliessen() })
  beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); await treiber.leeren() })

  it('Umbenennen ohne neue Kennung zieht Name, Ordner und updatedAt nach', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T') })
    const t1 = uhr(1)
    await updateShadowTwinSourceLocation({ libraryId: LIB, sourceId: 'q1', sourceName: 'neu.pdf', parentId: 'ordner-9', newSourceId: 'q1' })
    expect(await twin('q1')).toMatchObject({ sourceName: 'neu.pdf', parentId: 'ordner-9', createdAt: t0, updatedAt: t1 })
  })

  it('Verschieben mit neuer Kennung schluesselt Twin und Abschnitte um, Artefakte bleiben', async () => {
    await upsertShadowTwinArtifact({ ...kopf('alt'), artifactKey: transkript('alt'), markdown: md('T') })
    await saveTranscriptSegments(lauf('alt'))
    await updateShadowTwinSourceLocation({ libraryId: LIB, sourceId: 'alt', sourceName: 'alt.pdf', parentId: 'ordner-2', newSourceId: 'neu' })
    expect(await rekeyTranscriptSegments(LIB, 'alt', 'neu')).toBe(1)
    expect(await twin('alt')).toBeNull()
    expect(await twin('neu')).toMatchObject({ sourceId: 'neu', parentId: 'ordner-2', artifacts: { transcript: { markdown: md('T') } } })
    expect(await getTranscriptSegments({ libraryId: LIB, sourceId: 'alt' })).toBeNull()
    expect((await getTranscriptSegments({ libraryId: LIB, sourceId: 'neu' }))?.segments).toEqual(SEGMENTE)
    expect(await rekeyTranscriptSegments(LIB, 'neu', 'neu')).toBe(0)
  })

  it('Umzug wirft bei belegter neuer Kennung und bei fehlendem Twin, ohne etwas zu aendern', async () => {
    await upsertShadowTwinArtifact({ ...kopf('a'), artifactKey: transkript('a'), markdown: md('A') })
    await upsertShadowTwinArtifact({ ...kopf('b'), artifactKey: transkript('b'), markdown: md('B') })
    await expect(updateShadowTwinSourceLocation({ libraryId: LIB, sourceId: 'a', sourceName: 'x', parentId: 'p', newSourceId: 'b' }))
      .rejects.toThrow(/liegt schon ein Twin-Dokument/)
    await expect(updateShadowTwinSourceLocation({ libraryId: LIB, sourceId: 'fehlt', sourceName: 'x', parentId: 'p' }))
      .rejects.toThrow(/kein Twin-Dokument/)
    expect((await twin('a'))?.sourceName).toBe('a.pdf')
    await saveTranscriptSegments(lauf('a'))
    await saveTranscriptSegments(lauf('b'))
    await expect(rekeyTranscriptSegments(LIB, 'a', 'b')).rejects.toThrow()
  })

  it('Segmente loeschen trifft nur die eine Quelle; ohne Eintrag geschieht nichts', async () => {
    await saveTranscriptSegments(lauf('a'))
    await saveTranscriptSegments(lauf('b'))
    await deleteTranscriptSegments(LIB, 'a')
    await deleteTranscriptSegments(LIB, 'a')
    expect(await getTranscriptSegments({ libraryId: LIB, sourceId: 'a' })).toBeNull()
    expect((await getTranscriptSegments({ libraryId: LIB, sourceId: 'b' }))?.segments).toEqual(SEGMENTE)
  })

  it('Transkript-Korrektur: neuer Lauf ersetzt alle Angaben, Korrektur nur die Saetze', async () => {
    const t0 = uhr(0)
    await saveTranscriptSegments(lauf('q1'))
    const t1 = uhr(1)
    await saveTranscriptSegments({ ...lauf('q1', []), jobId: 'job-2', llmModel: 'modell', translatedChunks: [STUECK] })
    expect(await getTranscriptSegments({ libraryId: LIB, sourceId: 'q1' })).toEqual({
      libraryId: LIB, sourceId: 'q1', targetLanguage: 'de', jobId: 'job-2', llmModel: 'modell', dataLanguage: 'de',
      segments: [], translatedChunks: [STUECK], createdAt: t0, updatedAt: t1,
    })
    const t2 = uhr(2)
    const korrigiert = [{ ...SEGMENTE[1], text: 'Willkommen.' }]
    await updateTranscriptSegmentTexts({ libraryId: LIB, sourceId: 'q1', segments: korrigiert })
    expect(await getTranscriptSegments({ libraryId: LIB, sourceId: 'q1' })).toMatchObject({ jobId: 'job-2', segments: korrigiert, updatedAt: t2 })
    await expect(updateTranscriptSegmentTexts({ libraryId: LIB, sourceId: 'fehlt', segments: korrigiert })).rejects.toThrow(/Keine Segmente/)
  })

  it('Sammeldatei: Quellen ohne Dubletten, Rueckwaertsabfrage nach Namen, Artefakte bleiben', async () => {
    const t0 = uhr(0)
    await setzeSammeldateiQuellen({ ...kopf('s2', 'B.md'), quellenIds: ['q1', 'q2', 'q1'] })
    await setzeSammeldateiQuellen({ ...kopf('s1', 'A.md'), quellenIds: ['q1'] })
    expect(await twin('s2')).toEqual({ ...kopf('s2', 'B.md'), compositeSources: ['q1', 'q2'], artifacts: {}, filesystemSync: { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }, createdAt: t0, updatedAt: t0 })
    expect((await findeSammeldateienMitQuelle(LIB, 'q1')).map((d) => d.sourceName)).toEqual(['A.md', 'B.md'])
    await upsertShadowTwinArtifact({ ...kopf('s1', 'A.md'), artifactKey: transkript('s1'), markdown: md('A') })
    const t1 = uhr(1)
    await setzeSammeldateiQuellen({ ...kopf('s1', 'A.md'), quellenIds: ['q3'] })
    expect(await twin('s1')).toMatchObject({ compositeSources: ['q3'], createdAt: t0, updatedAt: t1, artifacts: { transcript: { markdown: md('A') } } })
    expect((await findeSammeldateienMitQuelle(LIB, 'q1')).map((d) => d.sourceId)).toEqual(['s2'])
    expect(await findeSammeldateienMitQuelle(LIB, 'q9')).toEqual([])
  })

  it('Suche nach Inhalt oder Name liefert Kopf und auf Wunsch den Erschliessungsstand', async () => {
    await upsertShadowTwinArtifact({ ...kopf('q1', 'bericht.pdf'), artifactKey: transkript('q1'), markdown: md('T') })
    await upsertShadowTwinArtifact({ ...kopf('q1', 'bericht.pdf'), artifactKey: transformation('q1', 'v'), markdown: md('V') })
    await upsertShadowTwinArtifact({ ...kopf('q2', 'anderes.pdf'), artifactKey: transkript('q2'), markdown: md('T') })
    expect(await findeQuellKandidaten({ libraryId: LIB, hashes: [], namen: ['bericht.pdf'], mitErschliessung: true, limit: 5 })).toEqual([
      { libraryId: LIB, sourceId: 'q1', sourceName: 'bericht.pdf', parentId: 'ordner-1', sourceContentHash: null, sourceSize: null, erschliessung: { transkript: true, transformationen: 1 } },
    ])
    expect(await findeQuellKandidaten({ libraryId: LIB, hashes: ['h'], namen: ['anderes.pdf', 'fehlt'], mitErschliessung: false, limit: 5 }))
      .toEqual([{ libraryId: LIB, sourceId: 'q2', sourceName: 'anderes.pdf', parentId: 'ordner-1', sourceContentHash: null, sourceSize: null }])
    expect(await findeQuellKandidaten({ libraryId: LIB, hashes: [], namen: [], mitErschliessung: false, limit: 5 })).toEqual([])
  })

  it('Uebergabe legt den Twin in der Ziel-Library an und weigert sich bei einem Duplikat', async () => {
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T') })
    const quelle = (await getShadowTwinsBySourceIds({ libraryId: LIB, sourceIds: ['q1'] })).get('q1')!
    const t5 = uhr(5)
    const quellkennung = { sourceContentHash: 'cd'.repeat(32), sourceSize: 7, sourceHashedAt: t5 }
    const ziel = { quelle, nachLibraryId: 'lib-ziel', sourceId: 'z1', sourceName: 'z1.pdf', parentId: 'root', userEmail: BESITZER, quellkennung }
    await legeTwinInZielAn(ziel)
    expect(await twin('z1', 'lib-ziel')).toEqual({
      libraryId: 'lib-ziel', sourceId: 'z1', sourceName: 'z1.pdf', parentId: 'root', userEmail: BESITZER, artifacts: quelle.artifacts,
      filesystemSync: { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }, createdAt: t5, updatedAt: t5, ...quellkennung,
    })
    await expect(legeTwinInZielAn(ziel)).rejects.toThrow()
    expect(await twin('q1')).not.toBeNull()
  })

  it('Sitzungs-Sichten: Transformationen einer Vorlage nach Namen, Beleg-Kopf nur an vorhandenen Twins', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q2', 'b.md'), artifactKey: transformation('q2', 'chatverlauf-de'), markdown: md('B', { werkzeug: 'code' }) })
    await upsertShadowTwinArtifact({ ...kopf('q1', 'a.md'), artifactKey: transformation('q1', 'chatverlauf-de'), markdown: md('A') })
    await upsertShadowTwinArtifact({ ...kopf('q3', 'c.md'), artifactKey: transformation('q3', 'andere'), markdown: md('C') })
    const t1 = uhr(1)
    await setzeQuellFrontmatter({ libraryId: LIB, sourceId: 'q2', fields: { vorhaben: ['V1'] }, sourceModifiedAt: null })
    expect(await findeTransformationenNachVorlage({ libraryId: LIB, template: 'chatverlauf-de', language: 'de' })).toEqual([
      { sourceId: 'q1', sourceName: 'a.md', parentId: 'ordner-1', frontmatter: { title: 'A' }, updatedAt: t0, sourceFrontmatter: null },
      { sourceId: 'q2', sourceName: 'b.md', parentId: 'ordner-1', frontmatter: { title: 'B', werkzeug: 'code' }, updatedAt: t0, sourceFrontmatter: { fields: { vorhaben: ['V1'] }, sourceModifiedAt: null } },
    ])
    expect((await twin('q2'))?.updatedAt).toBe(t1)
    expect((await findeTransformationenNachVorlage({ libraryId: LIB, template: 'chatverlauf-de', language: 'de', sourceIds: ['q2'] })).map((z) => z.sourceId)).toEqual(['q2'])
    await expect(setzeQuellFrontmatter({ libraryId: LIB, sourceId: 'fehlt', fields: {}, sourceModifiedAt: null })).rejects.toThrow(/kein Twin/)
  })
})
