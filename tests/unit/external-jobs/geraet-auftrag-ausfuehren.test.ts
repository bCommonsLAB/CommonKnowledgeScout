/**
 * Welle H4b: Ein Auftrag einer verbundenen Library laeuft auf dem Geraet.
 * Formular wie im direkten Weg (ohne Rueckruf, `useCache` aus dem Auftrag),
 * Secretary ueber den gewaehlten Weg, Ergebnis an die eigene Rueckruf-Route.
 * Secretary, Ticket und Rueckruf sind Attrappen (T1 laeuft noch nirgends).
 * H4b-2: PDF mit Abholen in Teilen.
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

  it('PDF (H4b-2): abgeholte Teile eingebettet an die Rueckruf-Route, keine Adressen, Merker danach vergessen', async () => {
    const repo = repoAttrappe()
    const zip = (n: number) => new Uint8Array([0x50, 0x4b, 3, 4, n])
    const auftragsErgebnis: SecretaryVomGeraetErgebnis = {
      art: 'auftrag', weg: { art: 'ticket-web-instanz', adresse: 'https://secretary.example.org' }, secretaryJobId: 'job-s1', wiederaufgenommen: false,
      abholung: {
        daten: { status: 'completed', results: { structured_data: { data: { extracted_text: '# Seite 1', metadata: { text_contents: [] } } } } },
        teile: [
          { pfad: '/api/pdf/jobs/job-s1/mistral-ocr-raw', typ: 'application/json', inhalt: new TextEncoder().encode('{"pages":[]}') },
          { pfad: '/api/pdf/jobs/job-s1/download-pages-archive', typ: 'application/zip', inhalt: zip(1) },
          { pfad: '/api/pdf/jobs/job-s1/mistral-ocr-images', typ: 'application/zip', inhalt: zip(2) },
        ],
        loeschung: { art: 'vom-secretary-geloescht' },
      },
    }
    const d = dienste({ secretary: vi.fn(async () => auftragsErgebnis) })
    const r = await geraetAuftragAusfuehren({ job: job('pdf'), file: datei('a.pdf', 'application/pdf'), ort: ORT, repo, extractStepName: 'extract_pdf', dienste: d })
    expect(r).toEqual({ art: 'auftrag', weg: 'ticket-web-instanz' })
    const eingabe = d.secretary.mock.calls[0][0] as { pfad: string; beiAuftragsnummer?: (p: Record<string, unknown>) => Promise<void> }
    expect(eingabe.pfad).toBe('/api/pdf/process-mistral-ocr')
    await eingabe.beiAuftragsnummer?.({ wiederaufnahme: { secretaryJobId: 'job-s1' } })
    expect(repo.setSecretaryTiming).toHaveBeenCalledWith('job-1', { wiederaufnahme: { secretaryJobId: 'job-s1' } })
    const koerper = d.rueckruf.mock.calls[0][1] as { phase: string; data: Record<string, unknown> }
    expect(koerper.phase).toBe('completed')
    expect(koerper.data).toMatchObject({
      extracted_text: '# Seite 1', mistral_ocr_raw: { pages: [] },
      pages_archive_data: Buffer.from(zip(1)).toString('base64'), pages_archive_filename: 'pages.zip',
      images_archive_data: Buffer.from(zip(2)).toString('base64'), images_archive_filename: 'mistral_ocr_images.zip',
    })
    expect(Object.keys(koerper.data).filter((k) => k.endsWith('_url'))).toEqual([])
    expect(repo.traceAddEvent).toHaveBeenCalledWith('job-1', expect.objectContaining({ name: 'geraet_secretary_teile', attributes: expect.objectContaining({ loeschung: 'vom-secretary-geloescht' }) }))
    expect(repo.setSecretaryTiming).toHaveBeenCalledWith('job-1', { wiederaufnahme: null })
  })

  it('PDF: lehnt die Rueckruf-Route ab, bleibt der Merker stehen', async () => {
    const repo = repoAttrappe()
    const ergebnis = {
      art: 'auftrag', weg: { art: 'ticket-web-instanz', adresse: 'https://s' }, secretaryJobId: 'job-s2', wiederaufgenommen: true,
      abholung: { daten: { results: { structured_data: { data: { extracted_text: 'x' } } } }, teile: [], loeschung: { art: 'vom-geraet-geloescht' } },
    } as SecretaryVomGeraetErgebnis
    const d = dienste({ secretary: vi.fn(async () => ergebnis), rueckruf: vi.fn(async () => ({ ok: false, status: 500 })) })
    await expect(
      geraetAuftragAusfuehren({ job: job('pdf'), file: datei('a.pdf', 'application/pdf'), ort: ORT, repo, extractStepName: 'extract_pdf', dienste: d }),
    ).rejects.toThrow(/HTTP 500/)
    expect(repo.setSecretaryTiming).not.toHaveBeenCalledWith('job-1', { wiederaufnahme: null })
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
