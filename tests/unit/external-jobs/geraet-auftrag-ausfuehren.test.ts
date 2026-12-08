/**
 * Welle H4b: Ein Auftrag einer verbundenen Library laeuft auf dem Geraet.
 * Formular wie im direkten Weg (ohne Rueckruf, `useCache` aus dem Auftrag),
 * Secretary ueber den gewaehlten Weg, Ergebnis an die eigene Rueckruf-Route.
 * Secretary, Ticket und Rueckruf sind Attrappen (T1 laeuft noch nirgends).
 */
import { describe, expect, it, vi } from 'vitest'
import { geraetAuftragAusfuehren, type GeraetDienste } from '@/lib/external-jobs/geraet-auftrag-ausfuehren'
import { geraetFormular } from '@/lib/external-jobs/geraet-formular'
import { GERAET_FEHLER_CODE, geraetZweig } from '@/lib/external-jobs/geraet-start-zweig'
import type { SecretaryVomGeraetErgebnis } from '@/lib/external-jobs/secretary-vom-geraet'
import type { ExternalJob } from '@/types/external-job'

const ORT = { adresse: 'https://web.example.org', libraryId: 'buero' }

function job(art: 'audio' | 'video' | 'pdf', optionen: Record<string, unknown> = {}): ExternalJob {
  return {
    jobId: 'job-1', jobSecretHash: 'h', job_type: art, operation: 'extract', worker: 'secretary', status: 'running',
    libraryId: 'buero', userEmail: 'lokal@geraet',
    correlation: { jobId: 'job-1', libraryId: 'buero', source: { name: 'a.mp3', itemId: 'i1' }, options: { targetLanguage: 'de', ...optionen } },
    parameters: { phases: { extract: true, template: false, ingest: false } },
    createdAt: new Date(), updatedAt: new Date(),
  } as ExternalJob
}

const datei = (name = 'a.mp3', typ = 'audio/mpeg') => new File([new Uint8Array([1, 2, 3])], name, { type: typ })

function repoAttrappe() {
  return {
    setSecretaryTiming: vi.fn(async () => {}),
    traceAddEvent: vi.fn(async () => {}),
    updateStep: vi.fn(async () => {}),
    setStatus: vi.fn(async () => true),
  }
}

function dienste(mehr: Partial<GeraetDienste> = {}): Partial<GeraetDienste> & { secretary: ReturnType<typeof vi.fn>; rueckruf: ReturnType<typeof vi.fn> } {
  const sofort: SecretaryVomGeraetErgebnis = {
    art: 'sofort', weg: { art: 'ticket-web-instanz', adresse: 'https://secretary.example.org' },
    antwort: { status: 'success', data: { transcription: { text: 'Hallo Welt' } }, usage: { tokens: 3 } },
  }
  return {
    wegFuer: vi.fn(async (ort) => ({ art: 'ticket-web-instanz' as const, ort })),
    secretary: vi.fn(async () => sofort),
    rueckruf: vi.fn(async () => ({ ok: true, status: 200 })),
    ...mehr,
  } as never
}

describe('geraetFormular', () => {
  it('Audio: Pfad der Ticket-Route, Felder ohne Rueckruf, Datei als Block', async () => {
    const f = await geraetFormular(job('audio', { useCache: false }), datei())
    expect(f.pfad).toBe('/api/audio/process')
    expect(f.felder).toMatchObject({ target_language: 'de', useCache: 'false' })
    expect(Object.keys(f.felder)).not.toContain('callback_url')
    expect(Object.keys(f.felder)).not.toContain('callback_token')
    expect(f.datei).toMatchObject({ name: 'a.mp3', typ: 'audio/mpeg' })
    expect(Array.from(f.datei.inhalt)).toEqual([1, 2, 3])
  })

  it('Video: eigene Route', async () => {
    expect((await geraetFormular(job('video'), datei('v.mp4', 'video/mp4'))).pfad).toBe('/api/video/process')
  })
})

describe('geraetAuftragAusfuehren', () => {
  it('Ticket-Weg: Secretary sofort, Weg am Auftrag, Ergebnis an die eigene Rueckruf-Route', async () => {
    const repo = repoAttrappe()
    const d = dienste()
    const r = await geraetAuftragAusfuehren({ job: job('audio'), file: datei(), ort: ORT, repo, extractStepName: 'extract_audio', dienste: d })
    expect(r).toEqual({ art: 'sofort', weg: 'ticket-web-instanz' })
    expect(d.secretary).toHaveBeenCalledWith(expect.objectContaining({ auftrag: 'job-1', pfad: '/api/audio/process', weg: { art: 'ticket-web-instanz', ort: ORT } }))
    expect(repo.setSecretaryTiming).toHaveBeenCalledWith('job-1', { weg: expect.objectContaining({ art: 'ticket-web-instanz', adresse: 'https://secretary.example.org' }) })
    expect(repo.traceAddEvent).toHaveBeenCalledWith('job-1', expect.objectContaining({ name: 'geraet_secretary_weg' }))
    const [jobId, koerper] = d.rueckruf.mock.calls[0] as [string, { phase: string; data: { extracted_text: string }; usage: unknown }]
    expect(jobId).toBe('job-1')
    expect(koerper).toMatchObject({ phase: 'completed', data: { extracted_text: 'Hallo Welt' }, usage: { tokens: 3 } })
  })

  it('PDF (Route mit Abholen in Teilen) wirft vor dem Senden laut (H4b-2)', async () => {
    const d = dienste()
    await expect(
      geraetAuftragAusfuehren({ job: job('pdf'), file: datei('a.pdf', 'application/pdf'), ort: ORT, repo: repoAttrappe(), extractStepName: 'extract_pdf', dienste: d }),
    ).rejects.toThrow(/H4b-2/)
    expect(d.secretary).not.toHaveBeenCalled()
    expect(d.wegFuer).not.toHaveBeenCalled()
  })

  it('lehnt die Rueckruf-Route ab, scheitert der Auftrag laut', async () => {
    const d = dienste({ rueckruf: vi.fn(async () => ({ ok: false, status: 500 })) })
    await expect(
      geraetAuftragAusfuehren({ job: job('audio'), file: datei(), ort: ORT, repo: repoAttrappe(), extractStepName: 'extract_audio', dienste: d }),
    ).rejects.toThrow(/HTTP 500/)
  })
})

describe('geraetZweig', () => {
  it('Fehler (Ticket verweigert): Auftrag und Schritt failed mit Klartext, kein zweiter Weg', async () => {
    const repo = repoAttrappe()
    const d = dienste({ secretary: vi.fn(async () => { throw new Error('Die Web-Instanz verweigert das Ticket: kein Mitgestalten.') }) })
    const r = await geraetZweig({ job: job('audio'), file: datei(), ort: ORT, repo, extractStepName: 'extract_audio', dienste: d })
    expect(r).toEqual({ status: 502, antwort: { error: 'Die Web-Instanz verweigert das Ticket: kein Mitgestalten.', code: GERAET_FEHLER_CODE } })
    expect(repo.setStatus).toHaveBeenCalledWith('job-1', 'failed', { error: { code: GERAET_FEHLER_CODE, message: expect.stringContaining('verweigert') } })
    expect(repo.updateStep).toHaveBeenLastCalledWith('job-1', 'extract_audio', expect.objectContaining({ status: 'failed' }))
    expect(d.rueckruf).not.toHaveBeenCalled()
  })

  it('Erfolg: Antwort der Start-Route mit Art und Weg', async () => {
    const r = await geraetZweig({ job: job('video'), file: datei('v.mp4', 'video/mp4'), ort: ORT, repo: repoAttrappe(), extractStepName: 'extract_video', dienste: dienste() })
    expect(r).toEqual({ status: 200, antwort: { ok: true, jobId: 'job-1', kind: 'geraet_sofort', weg: 'ticket-web-instanz' } })
  })
})
