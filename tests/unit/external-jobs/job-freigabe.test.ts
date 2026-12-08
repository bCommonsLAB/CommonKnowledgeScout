/**
 * Auftraege tragen die entschiedene Freigabe (E16, Welle F2): Die Bruecke
 * entscheidet vor dem Anlegen; ohne Wert entscheidet die Start-Route.
 */
import { describe, expect, it } from 'vitest'
import { freigabeParameter, ohneZwischenspeicherBeiIntern, transkriptKopieMitFreigabe } from '@/lib/external-jobs/job-freigabe'
import { buildSourceTranscribeJob, buildTemplateOnTextJob } from '@/lib/external-jobs/enqueue-secretary-job'
import { buildSourceMarkdownJob } from '@/lib/external-jobs/enqueue-markdown-job'
import { buildSourceImageJob } from '@/lib/external-jobs/enqueue-image-job'

const BASIS = { jobId: 'j1', jobSecretHash: 'h1', libraryId: 'lib', userEmail: 'a@b.c', ingest: false }
const QUELLE = { name: 'a.pdf', itemId: 'i1', parentId: 'p1' }

describe('freigabeParameter', () => {
  it('setzt das Feld nur mit Wert', () => {
    expect(freigabeParameter('intern')).toEqual({ freigabe: 'intern' })
    expect(freigabeParameter(undefined)).toEqual({})
  })
})

describe('Job-Bauer reichen parameters.freigabe durch', () => {
  it('Transkription, Vorlage auf Text, Markdown, Bild', () => {
    const jobs = [
      buildSourceTranscribeJob({ ...BASIS, source: QUELLE, mediaType: 'audio', freigabe: 'intern' }),
      buildTemplateOnTextJob({ ...BASIS, source: QUELLE, template: 't', freigabe: 'intern' }),
      buildSourceMarkdownJob({ ...BASIS, source: { ...QUELLE, name: 'a.md' }, template: 't', freigabe: 'intern' }),
      buildSourceImageJob({ ...BASIS, source: { ...QUELLE, name: 'a.jpg', mimeType: 'image/jpeg' }, template: 't', freigabe: 'intern' }),
    ]
    for (const job of jobs) expect(job.parameters?.freigabe).toBe('intern')
  })

  it('ohne Wert: kein Feld (die Start-Route entscheidet)', () => {
    const job = buildSourceTranscribeJob({ ...BASIS, source: QUELLE, mediaType: 'audio' })
    expect('freigabe' in (job.parameters ?? {})).toBe(false)
  })
})

describe('transkriptKopieMitFreigabe (Extract-Only, Kopie im Twin-Ordner)', () => {
  const args = { targetLanguage: 'de', sourceFileName: 'a.pdf' }

  it('stempelt die Freigabe des Auftrags ins Frontmatter der Kopie', () => {
    const kopie = transkriptKopieMitFreigabe('Text', { ...args, parameters: { freigabe: 'intern' } })
    expect(kopie).toMatch(/^---[\s\S]*freigabe: "intern"[\s\S]*---\n/)
    expect(kopie).toMatch(/source_file: "a.pdf"/)
    expect(kopie.endsWith('Text')).toBe(true)
  })

  it('ohne Wert am Auftrag: Text unveraendert', () => {
    expect(transkriptKopieMitFreigabe('Text', { ...args, parameters: {} })).toBe('Text')
  })
})

describe('ohneZwischenspeicherBeiIntern (F3)', () => {
  const job = (freigabe: string | undefined, options: Record<string, unknown>) => ({
    parameters: freigabe === undefined ? {} : { freigabe }, correlation: { options },
  })

  it('intern: useCache aus, gemeldet, wenn vorher an', () => {
    const r = ohneZwischenspeicherBeiIntern(job('intern', { useCache: true, x: 1 }))
    expect(r.job.correlation.options).toEqual({ useCache: false, x: 1 })
    expect(r.abgeschaltet).toBe(true)
    expect(ohneZwischenspeicherBeiIntern(job('intern', { useCache: false })).abgeschaltet).toBe(false)
  })

  it('oeffentlich oder ohne Wert: unveraendert', () => {
    const j = job('oeffentlich', { useCache: true })
    expect(ohneZwischenspeicherBeiIntern(j)).toEqual({ job: j, abgeschaltet: false })
    expect(ohneZwischenspeicherBeiIntern(job(undefined, { useCache: true })).abgeschaltet).toBe(false)
  })
})
