/**
 * Welle K2 — Builder des Bild-Jobs: Form der Pipeline-Route fuer Bilder
 * (kein Extract, Vorlage Pflicht), damit die Bruecke die Bildanalyse starten kann.
 */
import { describe, it, expect } from 'vitest'
import { buildSourceImageJob } from '@/lib/external-jobs/enqueue-image-job'

const BASE = {
  jobId: 'job-1', jobSecretHash: 'hash-1', libraryId: 'lib-1', userEmail: 'owner@example.org',
  source: { itemId: 'src-1', parentId: 'folder-1', name: 'Plakat.jpg', mimeType: 'image/jpeg' },
  template: 'bildanalyse', ingest: false,
}

describe('buildSourceImageJob', () => {
  it('baut einen Bild-Job ohne Extract, mit Vorlage und ohne Speicher-Option', () => {
    const job = buildSourceImageJob(BASE)
    expect(job).toMatchObject({ job_type: 'image', operation: 'extract', worker: 'secretary', status: 'queued' })
    expect(job.steps.map((s) => s.name)).toEqual(['extract_image', 'transform_template', 'ingest_rag'])
    expect(job.parameters).toEqual({
      targetLanguage: 'de', template: 'bildanalyse',
      phases: { extract: false, template: true, ingest: false },
      policies: { extract: 'ignore', metadata: 'do', ingest: 'ignore' },
    })
    expect(job.correlation).toMatchObject({ source: { mediaType: 'image', mimeType: 'image/jpeg', itemId: 'src-1', parentId: 'folder-1' } })
    // Ohne useCache nimmt die Start-Route false — der Speicher bleibt aus.
    expect(job.correlation?.options).toEqual({ targetLanguage: 'de' })
  })

  it('reicht Modell, Zielsprache, Erzwingen und Ingest durch', () => {
    const job = buildSourceImageJob({ ...BASE, llmModel: ' modell-x ', targetLanguage: 'it', erzwingen: true, ingest: true })
    expect(job.parameters).toMatchObject({
      llmModel: 'modell-x', targetLanguage: 'it',
      phases: { ingest: true }, policies: { metadata: 'force', ingest: 'do' },
    })
  })

  it('leitet den MIME-Typ aus der Endung ab, wenn der Speicher keinen nennt', () => {
    const job = buildSourceImageJob({ ...BASE, source: { itemId: 'src-2', parentId: 'folder-1', name: 'Foto.PNG' } })
    expect(job.correlation?.source?.mimeType).toBe('image/png')
  })

  it('scheitert laut ohne Vorlage und bei einer Quelle, die kein Bild ist', () => {
    expect(() => buildSourceImageJob({ ...BASE, template: '  ' })).toThrow(/template ist Pflicht/)
    expect(() => buildSourceImageJob({ ...BASE, source: { itemId: 's', parentId: 'f', name: 'Bericht.pdf', mimeType: 'application/pdf' } })).toThrow(/keinen Bild-MIME-Typ/)
  })
})
