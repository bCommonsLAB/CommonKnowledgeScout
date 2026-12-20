/**
 * Welle Q1-Sichtbarkeit — Befunde der Abnahme Q1 (20.12.2026, Library CPR).
 *
 * - Ein Volltext-Job mit falscher Adresse endete als failed „HTTP 403" ohne
 *   fehlerDetails und ohne Ereignis, obwohl der Trace beides kannte.
 * - Ob ein Index-Lauf den Volltext als Anhang einbettete, war nicht pruefbar:
 *   die Meldung stand nur im Log-Puffer.
 * - Der Volltext-Job erklaerte seinen abgeschalteten Ingest mit „Transformation
 *   liegt am Twin", ein Index-Lauf meldete den bestellten Template-Skip als Befund.
 */
import { describe, expect, it } from 'vitest'
import { ereignisseAusTrace } from '@/lib/mcp/job-ereignisse'
import { fehlerDetailsAusTrace } from '@/lib/mcp/job-fehler-details'
import { befundeFuerJob } from '@/lib/mcp/job-befunde'
import {
  INGEST_ABGESCHALTET_GRUND,
  INGEST_ABGESCHALTET_VOLLTEXT_GRUND,
  beschreibeSchritte,
  uebersprungenHinweis,
} from '@/lib/mcp/job-schritte'
import type { ExternalJobStep } from '@/types/external-job'

/** Nachbau des Jobs 820d82a6 (Testdatei mit nicht vorhandenem PDF). */
const GESCHEITERTER_ABRUF = {
  status: 'failed',
  error: { code: 'original_http_status', message: 'HTTP 403' },
  trace: {
    events: [
      {
        ts: new Date('2026-12-20T21:05:27.400Z'), spanId: 'preprocess', name: 'original_ueber_adresse_gescheitert',
        level: 'error', message: 'HTTP 403',
        attributes: { host: 'cpr-prod-cclw-document-admin-store.s3.eu-west-1.amazonaws.com', grund: 'http_status', versuche: 1, status: 403 },
      },
    ],
  },
}

const INDEX_LAUF_MIT_ANHANG = {
  status: 'completed',
  trace: {
    events: [
      { ts: new Date('2026-12-20T18:55:21.500Z'), spanId: 'ingest', name: 'ingest_anhang_entscheidung', attributes: { anhang: true, quelle: 'standard' } },
      {
        ts: new Date('2026-12-20T18:55:23.000Z'), spanId: 'ingest', name: 'ingest_anhang_chunks',
        attributes: { anhangChunks: 162, gesamt: 165, quellen: ['Decree 199-2021.md'], zeichen: 317_900 },
      },
    ],
  },
}

describe('Ereignisse des Volltexts und des Such-Anhangs', () => {
  it('reicht den gescheiterten Abruf als Ereignis durch', () => {
    const ereignisse = ereignisseAusTrace(GESCHEITERTER_ABRUF)
    expect(ereignisse).toHaveLength(1)
    expect(ereignisse[0]).toMatchObject({ name: 'original_ueber_adresse_gescheitert', quelle: 'trace', attribute: { grund: 'http_status', status: 403 } })
  })

  it('macht pruefbar, ob der Volltext in der Suche ist', () => {
    const namen = ereignisseAusTrace(INDEX_LAUF_MIT_ANHANG).map((e) => e.name)
    expect(namen).toEqual(['ingest_anhang_entscheidung', 'ingest_anhang_chunks'])
    expect(ereignisseAusTrace(INDEX_LAUF_MIT_ANHANG)[1].attribute).toMatchObject({ anhangChunks: 162, gesamt: 165 })
  })

  it('zeigt auch den gelungenen Abruf mit Pruefsumme', () => {
    const job = { trace: { events: [{ ts: '2026-12-20T18:53:35.000Z', name: 'original_ueber_adresse', attributes: { host: 'h', bytes: 62595, sha256: 'abc', versuche: 1 } }] } }
    expect(ereignisseAusTrace(job)[0]).toMatchObject({ name: 'original_ueber_adresse', attribute: { bytes: 62595, sha256: 'abc' } })
  })
})

describe('fehlerDetails beim gescheiterten Abruf', () => {
  it('nennt Schritt, Code wie job.error.code, HTTP-Status, Host und Versuche', () => {
    const details = fehlerDetailsAusTrace(GESCHEITERTER_ABRUF)
    expect(details).toEqual([{
      schritt: 'extract_pdf',
      zeitpunkt: '2026-12-20T21:05:27.400Z',
      code: 'original_http_status',
      meldung: 'HTTP 403 (Host cpr-prod-cclw-document-admin-store.s3.eu-west-1.amazonaws.com, 1 Versuch(e))',
      httpStatus: 403,
      url: null,
      antwortAuszug: null,
    }])
  })
})

const INDEX_SCHRITTE: ExternalJobStep[] = [
  { name: 'extract_pdf', status: 'completed', details: { skipped: true, reason: 'preprocess_has_markdown' } },
  { name: 'transform_template', status: 'completed', details: { skipped: true, reason: 'preprocess_frontmatter_valid' } },
  { name: 'ingest_rag', status: 'completed' },
]
const INDEX_PARAMETER = { phases: { extract: false, template: false, ingest: true } }

describe('bestellte Skips sind kein Befund', () => {
  it('Index-Lauf: Template-Skip ohne Hinweis und ohne Befund', () => {
    expect(uebersprungenHinweis({ status: 'completed', steps: INDEX_SCHRITTE, parameters: INDEX_PARAMETER })).toBeUndefined()
    expect(befundeFuerJob({ status: 'completed', steps: INDEX_SCHRITTE, ereignisse: [], parameters: INDEX_PARAMETER })).toEqual([])
  })

  it('ohne bestellte Phase bleibt der Hinweis (Gate hielt alte Transformation fuer gueltig)', () => {
    expect(uebersprungenHinweis({ status: 'completed', steps: INDEX_SCHRITTE })).toMatch(/TRANSFORMATION wurde uebersprungen/)
    expect(uebersprungenHinweis({ status: 'completed', steps: INDEX_SCHRITTE, parameters: { phases: { template: true } } }))
      .toMatch(/TRANSFORMATION wurde uebersprungen/)
  })
})

describe('Ingest eines Volltext-Laufs', () => {
  const schritte: ExternalJobStep[] = [{ name: 'ingest_rag', status: 'completed', details: { skipped: true, reason: 'phase_disabled' } }]

  it('erklaert den abgeschalteten Ingest als Transkript-Lauf', () => {
    expect(beschreibeSchritte(schritte, { volltext: true })[0].grund).toBe(INGEST_ABGESCHALTET_VOLLTEXT_GRUND)
    expect(INGEST_ABGESCHALTET_VOLLTEXT_GRUND).toMatch(/Transkript liegt am Twin/)
  })

  it('laesst andere Laeufe beim bisherigen Satz', () => {
    expect(beschreibeSchritte(schritte)[0].grund).toBe(INGEST_ABGESCHALTET_GRUND)
  })
})
