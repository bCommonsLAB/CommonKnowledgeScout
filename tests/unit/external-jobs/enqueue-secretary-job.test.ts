/**
 * @fileoverview Unit-Tests: Job-Builder der MCP-Erschliessung (Welle 5, Stufe 2).
 *
 * Die Builder muessen EXAKT die Form der bestehenden Job-Routen erzeugen —
 * der External-Jobs-Worker ist der Konsument (Strangler unveraendert).
 */

import { describe, it, expect } from 'vitest'
import { buildSourceTranscribeJob, buildTemplateOnTextJob } from '@/lib/external-jobs/enqueue-secretary-job'

const BASE = {
  jobId: 'job-1',
  jobSecretHash: 'hash-1',
  libraryId: 'lib-1',
  userEmail: 'peter@example.org',
  source: { itemId: 'src-1', parentId: 'folder-1', name: 'Climaclub.m4a' },
  // Welle I: Ingest ist Pflicht-Argument — die Bruecke entscheidet sichtbar.
  ingest: false,
}

describe('buildSourceTranscribeJob — Form der process-audio/video-Job-Routen', () => {
  it('ohne Template: Transcript-only (extract do, Rest ignore)', () => {
    const job = buildSourceTranscribeJob({ ...BASE, mediaType: 'audio' })
    expect(job).toMatchObject({
      job_type: 'audio', operation: 'transcribe', worker: 'secretary', status: 'queued',
    })
    expect(job.parameters).toMatchObject({
      policies: { extract: 'do', metadata: 'ignore', ingest: 'ignore' },
      phases: { extract: true, template: false, ingest: false, images: false },
    })
    expect(job.correlation.source).toMatchObject({
      mediaType: 'audio', itemId: 'src-1', parentId: 'folder-1', name: 'Climaclub.m4a',
    })
  })

  it('mit Template: voll erschliessen (extract+template+ingest)', () => {
    const job = buildSourceTranscribeJob({ ...BASE, mediaType: 'video', template: 'standard-meeting', ingest: true })
    expect(job.job_type).toBe('video')
    expect(job.parameters).toMatchObject({
      template: 'standard-meeting',
      policies: { extract: 'do', metadata: 'do', ingest: 'do' },
      phases: { extract: true, template: true, ingest: true },
    })
  })

  it('Welle K2: ohneSpeicher schaltet den Speicher des Secretary ab, sonst bleibt er an', () => {
    expect(buildSourceTranscribeJob({ ...BASE, mediaType: 'audio' }).correlation.options).toMatchObject({ useCache: true })
    expect(buildSourceTranscribeJob({ ...BASE, mediaType: 'audio', ohneSpeicher: false }).correlation.options).toMatchObject({ useCache: true })
    expect(buildSourceTranscribeJob({ ...BASE, mediaType: 'audio', ohneSpeicher: true }).correlation.options).toMatchObject({ useCache: false })
    expect(buildSourceTranscribeJob({ ...BASE, mediaType: 'video', ohneSpeicher: true }).correlation.options).toMatchObject({ useCache: false })
  })
})

describe('buildTemplateOnTextJob — Form der process-text-Job-Route', () => {
  it('haengt an der QUELLE und ueberspringt die Extraktion', () => {
    const job = buildTemplateOnTextJob({ ...BASE, template: 'standard-meeting', ingest: true })
    // Welle I2: ab Anlage running — der Worker darf ihn waehrend des Feeds nicht claimen.
    expect(job).toMatchObject({ job_type: 'text', operation: 'extract', status: 'running' })
    expect(job.parameters).toMatchObject({
      template: 'standard-meeting',
      policies: { extract: 'ignore', metadata: 'do', ingest: 'do' },
      phases: { extract: false, template: true, ingest: true },
    })
    // Die Transformation landet an der Familie der Quelle, nicht an einer Textdatei.
    expect(job.correlation.source.itemId).toBe('src-1')
    expect(job.correlation.source.mediaType).toBe('markdown')
  })

  it('leeres Template ist ein Fehler (kein stiller Transcript-only-Job)', () => {
    expect(() => buildTemplateOnTextJob({ ...BASE, template: '   ' })).toThrow(/template/)
  })
})

describe('resolveSpeakerMode (Welle B)', () => {
  it('Job-Option vor Standard; Library-Voreinstellung abgeschaltet (Owner 10.10.2026)', async () => {
    const { resolveSpeakerMode } = await import('@/lib/external-jobs/audio-context')
    const lib = { config: { transcriptionSpeakerMode: true } } as unknown as import('@/types/library').Library
    expect(resolveSpeakerMode({ speakerMode: false }, lib)).toEqual({ speakerMode: false, speakerModeSource: 'job' })
    expect(resolveSpeakerMode({}, lib)).toEqual({ speakerMode: false, speakerModeSource: 'default' })
    expect(resolveSpeakerMode(undefined, undefined)).toEqual({ speakerMode: false, speakerModeSource: 'default' })
  })
})
