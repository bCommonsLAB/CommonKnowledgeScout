/**
 * Welle H4b-3: Audio und Video laufen mit Ticket seit Secretary-T1b als
 * Auftrag. Das Ergebnis steht ganz im Status (`results.structured_data` =
 * Antwort der synchronen Route), Teile gibt es keine. Der Rueckruf an die
 * eigene Rueckruf-Route sieht aus wie im synchronen Weg.
 */
import { describe, expect, it, vi } from 'vitest'
import { geraetAuftragAusfuehren, type GeraetDienste } from '@/lib/external-jobs/geraet-auftrag-ausfuehren'
import { medienErgebnisAlsRueckruf } from '@/lib/external-jobs/geraet-medien-ergebnis'
import type { AbholErgebnis } from '@/lib/external-jobs/secretary-auftrag-abholen'
import type { SecretaryVomGeraetErgebnis } from '@/lib/external-jobs/secretary-vom-geraet'
import type { ExternalJob } from '@/types/external-job'

const AUDIO_ANTWORT = {
  status: 'success',
  data: { transcription: { text: 'Guten Morgen', segments: [{ text: 'Guten Morgen', start: 0, end: 1 }] }, segments: [{ id: 1 }] },
}

function abholung(mehr: Partial<AbholErgebnis> = {}, sd: unknown = AUDIO_ANTWORT): AbholErgebnis {
  return {
    daten: { job_id: 'job-a', job_type: 'audio', status: 'completed', results: { markdown_content: 'Guten Morgen', structured_data: sd } },
    teile: [], loeschung: { art: 'vom-secretary-geloescht' }, ...mehr,
  }
}

describe('medienErgebnisAlsRueckruf', () => {
  it('Audio: Text, Transkription und Segmente wie im synchronen Weg', () => {
    expect(medienErgebnisAlsRueckruf(abholung(), 'job-a', 'audio')).toMatchObject({
      phase: 'completed',
      data: { extracted_text: 'Guten Morgen', transcription: { text: 'Guten Morgen' }, segments: [{ id: 1 }] },
    })
  })

  it('Video: Ergebnis der Video-Antwort bleibt dabei', () => {
    const sd = { status: 'success', data: { transcription: { text: 'Film' }, result: { title: 'Clip' } } }
    expect(medienErgebnisAlsRueckruf(abholung({}, sd), 'job-v', 'video')).toMatchObject({ data: { extracted_text: 'Film', result: { title: 'Clip' } } })
  })

  it.each([
    ['ohne structured_data', abholung({}, null), /structured_data fehlt/],
    ['Fehler im Ergebnis', abholung({}, { status: 'error', error: { code: 'X' } }), /meldet im Ergebnis einen Fehler/],
    ['ohne data', abholung({}, { status: 'success' }), /keinen Block „data“/],
    ['mit Teilen', abholung({ teile: [{ pfad: '/api/jobs/job-a/download-archive', typ: 'application/zip', inhalt: new Uint8Array(2) }] }), /keine/],
  ])('%s: laut', (_name, a, meldung) => {
    expect(() => medienErgebnisAlsRueckruf(a, 'job-a', 'audio')).toThrow(meldung)
  })

  it('PDF ist kein Medien-Auftrag', () => {
    expect(() => medienErgebnisAlsRueckruf(abholung(), 'job-a', 'pdf')).toThrow(/kein Audio- oder Video-Auftrag/)
  })
})

describe('geraetAuftragAusfuehren: Audio mit Ticket als Auftrag', () => {
  it('Ergebnis aus dem Status an die Rueckruf-Route, Trace, Merker danach vergessen', async () => {
    const repo = { setSecretaryTiming: vi.fn(async () => {}), traceAddEvent: vi.fn(async () => {}), updateStep: vi.fn(async () => {}) }
    const ergebnis: SecretaryVomGeraetErgebnis = {
      art: 'auftrag', weg: { art: 'ticket-web-instanz', adresse: 'https://s' }, secretaryJobId: 'job-a', wiederaufgenommen: false, abholung: abholung(),
    }
    const d = {
      wegFuer: vi.fn(async (ort) => ({ art: 'ticket-web-instanz' as const, ort })),
      secretary: vi.fn(async () => ergebnis),
      rueckruf: vi.fn(async () => ({ ok: true, status: 200 })),
    } as Partial<GeraetDienste> & { rueckruf: ReturnType<typeof vi.fn> }
    const job = {
      jobId: 'job-1', job_type: 'audio', libraryId: 'buero', userEmail: 'lokal@geraet', status: 'running',
      correlation: { jobId: 'job-1', libraryId: 'buero', source: { name: 'a.mp3', itemId: 'i1' }, options: { targetLanguage: 'de' } },
      parameters: { phases: { extract: true, template: true, ingest: false } },
    } as unknown as ExternalJob
    const file = new File([new Uint8Array([1, 2, 3])], 'a.mp3', { type: 'audio/mpeg' })
    const r = await geraetAuftragAusfuehren({ job, file, ort: { adresse: 'https://web.example.org', libraryId: 'buero' }, repo, extractStepName: 'extract_audio', dienste: d })
    expect(r).toEqual({ art: 'auftrag', weg: 'ticket-web-instanz' })
    expect(d.rueckruf.mock.calls[0][1]).toMatchObject({ phase: 'completed', data: { extracted_text: 'Guten Morgen' } })
    expect(repo.traceAddEvent).toHaveBeenCalledWith('job-1', expect.objectContaining({ name: 'geraet_secretary_weg', attributes: expect.objectContaining({ art: 'auftrag' }) }))
    expect(repo.traceAddEvent).toHaveBeenCalledWith('job-1', expect.objectContaining({ name: 'geraet_secretary_teile', attributes: expect.objectContaining({ secretaryJobId: 'job-a', genutzt: [] }) }))
    expect(repo.setSecretaryTiming).toHaveBeenCalledWith('job-1', { wiederaufnahme: null })
  })
})
