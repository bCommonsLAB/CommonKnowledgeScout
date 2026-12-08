/**
 * Welle H4b-2, Punkt 1: Abgeholte Teile eines Secretary-Auftrags (PDF, Office)
 * den Feldern der Rueckruf-Route zuordnen. Pfade nach
 * `docs/tickets-web-instanz.md` (Secretary, T1, §4), Zuordnung wie im
 * SSE-Endereignis des Secretary. Keine Adressen im Rueckruf, unbekannte Teile laut.
 */
import { describe, expect, it } from 'vitest'
import { teileAlsRueckruf } from '@/lib/external-jobs/geraet-teile-zuordnen'
import type { AbgeholterTeil, AbholErgebnis } from '@/lib/external-jobs/secretary-auftrag-abholen'

const ID = 'job-abc'
const zip = (n: number) => new Uint8Array([0x50, 0x4b, 3, 4, n])
const teil = (pfad: string, inhalt: Uint8Array, typ = 'application/zip'): AbgeholterTeil => ({ pfad, typ, inhalt })
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')

function abholung(teile: AbgeholterTeil[], data: Record<string, unknown> = { extracted_text: 'Text', metadata: { text_contents: [1] } }): AbholErgebnis {
  return { daten: { status: 'completed', results: { structured_data: { status: 'success', data } } }, teile, loeschung: { art: 'vom-secretary-geloescht' } }
}

describe('teileAlsRueckruf', () => {
  it('Office: Archiv als images_archive_data, Markdown ungenutzt (Text steht im Auftrag)', () => {
    const r = teileAlsRueckruf(abholung([
      teil(`/api/office/jobs/${ID}/markdown`, new TextEncoder().encode('# x'), 'text/markdown'),
      teil(`/api/jobs/${ID}/download-archive`, zip(1)),
    ]), ID)
    expect(r.body).toEqual({
      phase: 'completed',
      data: { extracted_text: 'Text', metadata: { text_contents: [1] }, images_archive_data: b64(zip(1)), images_archive_filename: 'images.zip' },
    })
    expect(r.genutzt).toEqual([{ pfad: `/api/jobs/${ID}/download-archive`, feld: 'images_archive_data', bytes: 5 }])
    expect(r.ungenutzt).toEqual([{ pfad: `/api/office/jobs/${ID}/markdown`, grund: expect.stringContaining('extracted_text') }])
  })

  it('Mistral mit Seiten: Rohdaten als Objekt, Seiten und Bilder eingebettet, Archiv ungenutzt', () => {
    const r = teileAlsRueckruf(abholung([
      teil(`/api/pdf/jobs/${ID}/mistral-ocr-raw`, new TextEncoder().encode('{"pages":[{"index":0}]}'), 'application/json'),
      teil(`/api/pdf/jobs/${ID}/download-pages-archive`, zip(2)),
      teil(`/api/pdf/jobs/${ID}/mistral-ocr-images`, zip(3)),
      teil(`/api/jobs/${ID}/download-archive`, zip(4)),
    ]), ID)
    expect(r.body.data).toMatchObject({
      mistral_ocr_raw: { pages: [{ index: 0 }] },
      pages_archive_data: b64(zip(2)), pages_archive_filename: 'pages.zip',
      images_archive_data: b64(zip(3)), images_archive_filename: 'mistral_ocr_images.zip',
    })
    expect(Object.keys(r.body.data).filter((k) => k.endsWith('_url'))).toEqual([])
    expect(r.ungenutzt.map((u) => u.pfad)).toEqual([`/api/jobs/${ID}/download-archive`])
  })

  it('Standard-PDF ohne Teile: nur Text und Metadaten', () => {
    expect(teileAlsRueckruf(abholung([]), ID).body.data).toEqual({ extracted_text: 'Text', metadata: { text_contents: [1] } })
  })

  it('kein ZIP (leere Bilder-Antwort): ungenutzt mit Grund, kein Fehler', () => {
    const r = teileAlsRueckruf(abholung([teil(`/api/pdf/jobs/${ID}/mistral-ocr-images`, new Uint8Array([1, 2]), 'application/json')]), ID)
    expect(r.body.data.images_archive_data).toBeUndefined()
    expect(r.ungenutzt[0].grund).toMatch(/kein ZIP/)
  })

  it.each([
    ['unbekannter Pfad', [teil(`/api/jobs/${ID}/geheim`, zip(1))], /Unbekannter Teil/],
    ['Pfad eines anderen Auftrags', [teil('/api/jobs/job-fremd/download-archive', zip(1))], /gehört nicht zu Auftrag/],
    ['doppelter Teil', [teil(`/api/jobs/${ID}/download-archive`, zip(1)), teil(`/api/jobs/${ID}/download-archive`, zip(2))], /zweimal/],
    ['Rohdaten kein JSON', [teil(`/api/pdf/jobs/${ID}/mistral-ocr-raw`, new Uint8Array([0x7b]))], /kein JSON/],
  ])('%s: wirft laut', (_n, teile, meldung) => {
    expect(() => teileAlsRueckruf(abholung(teile), ID)).toThrow(meldung)
  })

  it('fertiger Auftrag ohne Text: wirft laut', () => {
    expect(() => teileAlsRueckruf(abholung([], { metadata: {} }), ID)).toThrow(/keinen extrahierten Text/)
    expect(() => teileAlsRueckruf({ daten: { status: 'completed' }, teile: [], loeschung: { art: 'nicht-vorgesehen' } }, ID)).toThrow(/structured_data/)
  })
})
