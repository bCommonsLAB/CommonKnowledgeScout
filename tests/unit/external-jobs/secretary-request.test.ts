import { describe, expect, it, vi } from 'vitest'
import { prepareSecretaryRequest } from '@/lib/external-jobs/secretary-request'
import type { ExternalJob } from '@/types/external-job'

vi.mock('@/lib/env', () => ({
  getSecretaryConfig: () => ({ baseUrl: 'http://127.0.0.1:5001/api', apiKey: 'test-key' }),
}))

vi.mock('@/lib/debug/logger', () => ({
  FileLogger: {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
  },
}))

function createFile(name: string, mimeType: string): File {
  return new File([new Blob(['x'], { type: mimeType })], name, { type: mimeType })
}

function createJob(partial: Partial<ExternalJob>): ExternalJob {
  const now = new Date()
  return {
    jobId: 'job-1',
    jobSecretHash: 'hash',
    job_type: 'pdf',
    operation: 'extract',
    worker: 'secretary',
    status: 'queued',
    libraryId: 'lib-1',
    userEmail: 'u@example.com',
    correlation: {
      jobId: 'job-1',
      libraryId: 'lib-1',
      source: { mediaType: 'pdf', name: 'doc.pdf', itemId: 'it-1', parentId: 'p-1' },
      options: {},
    },
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}

function getStringField(formData: FormData, key: string): string | null {
  const v = formData.get(key)
  return typeof v === 'string' ? v : null
}

describe('prepareSecretaryRequest', () => {
  it('builds PDF mistral_ocr request with callback und uebersetzt die neuen Page-Image-Flags', () => {
    // Hard-Rename: Aus dem alten includePageImages werden zwei orthogonale Flags
    // includePreviewPages (Low-Res ~360 px) und includeHighResPages (200 DPI).
    // Defaults bei mistral_ocr: beide true.
    const job = createJob({
      job_type: 'pdf',
      correlation: {
        jobId: 'job-pdf',
        libraryId: 'lib-1',
        source: { mediaType: 'pdf', name: 'doc.pdf', itemId: 'it1', parentId: 'p1' },
        options: {
          extractionMethod: 'mistral_ocr',
          includeOcrImages: true,
          includePreviewPages: true,
          includeHighResPages: true,
          useCache: true,
          targetLanguage: 'de',
        },
      },
    })

    const cfg = prepareSecretaryRequest(job, createFile('doc.pdf', 'application/pdf'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/pdf/process-mistral-ocr')
    expect(cfg.headers.Authorization).toContain('test-key')
    expect(getStringField(cfg.formData, 'callback_url')).toBe('https://app/cb')
    expect(getStringField(cfg.formData, 'callback_token')).toBe('secret')
    // Die neuen, getrennten Flags muessen 1:1 an den Secretary-Service durchgereicht werden.
    expect(getStringField(cfg.formData, 'includePreviewPages')).toBe('true')
    expect(getStringField(cfg.formData, 'includeHighResPages')).toBe('true')
    // Wichtig: Am /api/pdf/process-mistral-ocr-Endpoint heisst der Parameter laut
    // offizieller Secretary-Doku "includeOCRImages" (grosses OCR).
    expect(getStringField(cfg.formData, 'includeOCRImages')).toBe('true')
    // Der alte Schluessel includeImages und includePageImages duerfen NICHT am Mistral-Endpoint stehen.
    expect(getStringField(cfg.formData, 'includeImages')).toBeNull()
    expect(getStringField(cfg.formData, 'includePageImages')).toBeNull()
  })

  it('PDF mistral_ocr Defaults: ohne explizite Page-Image-Flags werden beide Flags auf true gesetzt', () => {
    // Wenn die Job-Optionen keine Page-Image-Flags enthalten, soll die Outbound-Schicht
    // bei mistral_ocr beide Defaults (Preview + HighRes) auf true setzen.
    const job = createJob({
      job_type: 'pdf',
      correlation: {
        jobId: 'job-pdf-defaults',
        libraryId: 'lib-1',
        source: { mediaType: 'pdf', name: 'doc.pdf', itemId: 'it1', parentId: 'p1' },
        options: { extractionMethod: 'mistral_ocr' },
      },
    })

    const cfg = prepareSecretaryRequest(job, createFile('doc.pdf', 'application/pdf'), 'https://app/cb', 'secret')
    expect(getStringField(cfg.formData, 'includePreviewPages')).toBe('true')
    expect(getStringField(cfg.formData, 'includeHighResPages')).toBe('true')
  })

  it('PDF mistral_ocr: explizit deaktivierte Flags werden korrekt weitergereicht', () => {
    // includePreviewPages=false und includeHighResPages=true: nur HighRes anfordern.
    const job = createJob({
      job_type: 'pdf',
      correlation: {
        jobId: 'job-pdf-only-highres',
        libraryId: 'lib-1',
        source: { mediaType: 'pdf', name: 'doc.pdf', itemId: 'it1', parentId: 'p1' },
        options: {
          extractionMethod: 'mistral_ocr',
          includePreviewPages: false,
          includeHighResPages: true,
        },
      },
    })

    const cfg = prepareSecretaryRequest(job, createFile('doc.pdf', 'application/pdf'), 'https://app/cb', 'secret')
    expect(getStringField(cfg.formData, 'includePreviewPages')).toBe('false')
    expect(getStringField(cfg.formData, 'includeHighResPages')).toBe('true')
  })

  // Template-Disziplin: Phase 1 (Extract) und Phase 2 (Template) sind klar
  // getrennt. Der Secretary-Service bekommt NIE ein 'template'-Feld — die
  // Template-Transformation passiert lokal in phase-template.ts. Frueheres
  // Verhalten ("extract-only shortcut": bei phases.template=false das
  // Template trotzdem mit-senden, damit Secretary beides in einem Call
  // erledigt) wurde 2026-04-30 entfernt, weil:
  //   - Template-Files leben im UI/DB, nicht im Secretary
  //   - Secretary scheiterte mit "Template ... konnte nicht gelesen werden"
  //   - Worker markierte den Step trotzdem als 'completed', step.error blieb
  //     stehen → Mix-State-Bug, schwer debugbar
  //   - Symmetriebruch: phases.template=true → kein Template, false → Template
  //     (war konzeptionell verkehrt herum)
  // Siehe Job ae632f5c-... (M4A "Besprechung Alex martina aryan").

  it('does NOT send template to /audio/process when template-phase is enabled', () => {
    const job = createJob({
      job_type: 'audio',
      correlation: {
        jobId: 'job-audio',
        libraryId: 'lib-1',
        source: { mediaType: 'audio', name: 'Analyse Asana.m4a', itemId: 'it2', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: true },
      },
      parameters: { template: 'besprechung', phases: { extract: true, template: true, ingest: false } },
    })

    const cfg = prepareSecretaryRequest(job, createFile('Analyse Asana.m4a', 'audio/mp4'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/audio/process')
    expect(getStringField(cfg.formData, 'template')).toBeNull()
  })

  it('does NOT send template to /audio/process when template-phase is disabled (regression: extract-only shortcut entfernt 2026-04-30)', () => {
    // Regression-Test fuer den 2026-04-30 entfernten "extract-only shortcut".
    // Vorher: template wurde GERADE DANN mitgesendet, wenn phases.template=false
    // war. Das hat den Secretary an fehlenden Template-Files scheitern lassen.
    // Jetzt: Secretary bekommt nie ein Template — egal welcher phase-Zustand.
    const job = createJob({
      job_type: 'audio',
      correlation: {
        jobId: 'job-audio2',
        libraryId: 'lib-1',
        source: { mediaType: 'audio', name: 'a.mp3', itemId: 'it2', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: true },
      },
      parameters: { template: 'besprechung', phases: { extract: true, template: false, ingest: false } },
    })

    const cfg = prepareSecretaryRequest(job, createFile('a.mp3', 'audio/mpeg'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/audio/process')
    expect(getStringField(cfg.formData, 'template')).toBeNull()
  })

  it('does NOT send template to /video/process when template-phase is enabled', () => {
    const job = createJob({
      job_type: 'video',
      correlation: {
        jobId: 'job-video',
        libraryId: 'lib-1',
        source: { mediaType: 'video', name: 'v.mp4', itemId: 'it3', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: false },
      },
      parameters: { template: 'besprechung', phases: { extract: true, template: true, ingest: false } },
    })

    const cfg = prepareSecretaryRequest(job, createFile('v.mp4', 'video/mp4'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/video/process')
    expect(getStringField(cfg.formData, 'template')).toBeNull()
  })

  it('does NOT send template to /video/process when template-phase is disabled (regression)', () => {
    const job = createJob({
      job_type: 'video',
      correlation: {
        jobId: 'job-video2',
        libraryId: 'lib-1',
        source: { mediaType: 'video', name: 'v2.mp4', itemId: 'it3', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: false },
      },
      parameters: { template: 'besprechung', phases: { extract: true, template: false, ingest: false } },
    })

    const cfg = prepareSecretaryRequest(job, createFile('v2.mp4', 'video/mp4'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/video/process')
    expect(getStringField(cfg.formData, 'template')).toBeNull()
  })

  // P3a: Kontext im Datei-Weg + Sprecher-Endpunkt
  it('Audio normal: prompt und keywords (JSON-Liste) gehen an /audio/process', () => {
    const job = createJob({
      job_type: 'audio',
      correlation: {
        jobId: 'job-audio-ctx', libraryId: 'lib-1',
        source: { mediaType: 'audio', name: 'a.m4a', itemId: 'it2', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: true },
      },
    })
    const cfg = prepareSecretaryRequest(job, createFile('a.m4a', 'audio/mp4'), 'https://app/cb', 'secret', {
      audioContext: {
        prompt: 'Vortrag zu Armut', keywords: ['Peter Aichner', 'Caritas'], speakerMode: false, speakerModeSource: 'library',
        languages: ['de', 'it'], languagesSource: 'library',
      },
    })
    expect(cfg.url).toBe('http://127.0.0.1:5001/api/audio/process')
    expect(getStringField(cfg.formData, 'prompt')).toBe('Vortrag zu Armut')
    expect(JSON.parse(getStringField(cfg.formData, 'keywords') ?? '[]')).toEqual(['Peter Aichner', 'Caritas'])
    // Gemischte Aufnahme: ohne languages uebersetzt das Modell (Prueffall 09.10.2026).
    expect(JSON.parse(getStringField(cfg.formData, 'languages') ?? '[]')).toEqual(['de', 'it'])
    // Transkript = Original: nie uebersetzen (Owner 10.10.2026).
    expect(getStringField(cfg.formData, 'translate')).toBe('false')
    expect(getStringField(cfg.formData, 'template')).toBeNull()
  })

  it('Audio Sprecher-Modus: /audio/process-diarized, Kontext wird NICHT gesendet', () => {
    const job = createJob({
      job_type: 'audio',
      correlation: {
        jobId: 'job-audio-diar', libraryId: 'lib-1',
        source: { mediaType: 'audio', name: 'a.m4a', itemId: 'it2', parentId: 'p1' },
        options: { targetLanguage: 'de', sourceLanguage: 'auto', useCache: false },
      },
    })
    const cfg = prepareSecretaryRequest(job, createFile('a.m4a', 'audio/mp4'), 'https://app/cb', 'secret', {
      audioContext: { prompt: 'Vortrag', keywords: ['X'], speakerMode: true, speakerModeSource: 'job', languages: ['de', 'it'], languagesSource: 'job' },
    })
    expect(cfg.url).toBe('http://127.0.0.1:5001/api/audio/process-diarized')
    expect(getStringField(cfg.formData, 'prompt')).toBeNull()
    expect(getStringField(cfg.formData, 'keywords')).toBeNull()
    expect(getStringField(cfg.formData, 'languages')).toBeNull()
    // Der Sprecher-Endpunkt kennt kein target_language (Dienst-Doku); source_language bleibt.
    expect(getStringField(cfg.formData, 'target_language')).toBeNull()
    expect(getStringField(cfg.formData, 'source_language')).toBe('auto')
    expect(getStringField(cfg.formData, 'callback_url')).toBe('https://app/cb')
  })

  it('Audio ohne aufgeloesten Kontext: Bestandsverhalten (nur Datei + Sprachen, normaler Endpunkt)', () => {
    const job = createJob({
      job_type: 'audio',
      correlation: {
        jobId: 'job-audio-plain', libraryId: 'lib-1',
        source: { mediaType: 'audio', name: 'a.mp3', itemId: 'it2', parentId: 'p1' },
        options: { targetLanguage: 'en' },
      },
    })
    const cfg = prepareSecretaryRequest(job, createFile('a.mp3', 'audio/mpeg'), 'https://app/cb', 'secret')
    expect(cfg.url).toContain('/audio/process')
    expect(cfg.url).not.toContain('diarized')
    expect(getStringField(cfg.formData, 'prompt')).toBeNull()
    expect(getStringField(cfg.formData, 'keywords')).toBeNull()
    expect(getStringField(cfg.formData, 'useCache')).toBe('false')
  })

  it('wirft bei job_type image (Bildanalyse läuft nicht über PDF-Endpoints)', () => {
    const job = createJob({
      job_type: 'image',
      correlation: {
        jobId: 'job-img',
        libraryId: 'lib-1',
        source: { mediaType: 'image', name: 'x.jpg', itemId: 'it4', parentId: 'p1' },
        options: { targetLanguage: 'de' },
      },
    })
    expect(() =>
      prepareSecretaryRequest(job, createFile('x.jpg', 'image/jpeg'), 'https://app/cb', 'secret')
    ).toThrow(/job_type "image"/)
  })
})

 
describe('prepareSecretaryRequest: Kennungen fuer die Metrik des Secretary (Welle K1)', () => {
  const faelle: Array<[ExternalJob['job_type'], string, string]> = [
    ['pdf', 'doc.pdf', 'application/pdf'],
    ['office', 'doc.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['audio', 'a.mp3', 'audio/mpeg'],
    ['video', 'v.mp4', 'video/mp4'],
  ]

  it.each(faelle)('%s traegt Library, Job und Quelldatei', (jobType, name, mime) => {
    const job = createJob({ job_type: jobType })
    const { headers } = prepareSecretaryRequest(job, createFile(name, mime), 'http://localhost/cb', 'secret')
    expect(headers).toMatchObject({
      'X-Library-Id': 'lib-1',
      'X-Job-Id': 'job-1',
      'X-Source-Item-Id': 'it-1',
      Authorization: 'Bearer test-key',
    })
  })

  it('reicht die Worker-Kennungen der Start-Anfrage durch', () => {
    const startKopfzeilen = new Headers({ 'x-worker-id': 'w-1', 'x-start-request-id': 'req-1' })
    const { headers } = prepareSecretaryRequest(createJob({}), createFile('doc.pdf', 'application/pdf'), 'http://localhost/cb', 'secret', { startKopfzeilen })
    expect(headers['X-Worker-Id']).toBe('w-1')
    expect(headers['X-Start-Request-Id']).toBe('req-1')
  })
})
