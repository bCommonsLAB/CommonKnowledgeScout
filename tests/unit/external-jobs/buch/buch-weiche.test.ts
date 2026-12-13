/**
 * Weiche Buch-Ablauf / ein Aufruf (Owner 12.12.2026): Der Vorlagen-Schalter
 * erlaubt den Buch-Ablauf; laufen darf er nur bei Seitenmarkern, einem Werk
 * laenger als ein Fenster und einem gefundenen Inhaltsverzeichnis. Kurze
 * PDFs, Broschueren und Artikel bleiben beim bisherigen Weg.
 */
import { describe, expect, it, vi } from 'vitest'
import { entscheideBuchAblauf } from '@/lib/external-jobs/buch/buch-weiche'
import { BUCH_TRANSKRIPT } from './buch-fixture'

vi.mock('@/lib/external-jobs/template-run', () => ({ runTemplateTransform: vi.fn() }))
vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: vi.fn() }))

import { bereiteBuchAufrufVor } from '@/lib/external-jobs/buch/buch-vorbereiten'
import { runTemplateTransform } from '@/lib/external-jobs/template-run'

/** Das Test-Buch, mit Fuelltext auf ueber 20.000 Zeichen gebracht (Inhaltsverzeichnis bleibt). */
const LANGES_BUCH = BUCH_TRANSKRIPT.replace(/(--- Seite 6 ---\nOUVERTÜRE\n\n)/, `$1${'Langer Text. '.repeat(2_000)}`)

describe('entscheideBuchAblauf', () => {
  it('Buch: Seitenmarker, laenger als ein Fenster, Inhaltsverzeichnis gefunden', () => {
    const w = entscheideBuchAblauf(LANGES_BUCH, 10_000)
    expect(w).toMatchObject({ buchAblauf: true, grund: 'buch', seiten: 13, verzeichnis: { vonSeite: 3, bisSeite: 4 } })
    expect(w.zeichen).toBeGreaterThan(10_000)
  })

  it('kurzes PDF: passt in ein Fenster → ein Aufruf', () => {
    expect(entscheideBuchAblauf(BUCH_TRANSKRIPT, 200_000)).toMatchObject({ buchAblauf: false, grund: 'passt_in_ein_fenster', seiten: 13 })
  })

  it('langes PDF ohne Inhaltsverzeichnis → ein Aufruf', () => {
    const ohneVerzeichnis = LANGES_BUCH.replace('# Inhalt', 'Vorbemerkung')
    expect(entscheideBuchAblauf(ohneVerzeichnis, 10_000)).toMatchObject({ buchAblauf: false, grund: 'kein_inhaltsverzeichnis', verzeichnis: null })
  })

  it('Audio, Webseite, Markdown ohne Seitenmarker → ein Aufruf, kein Fehler', () => {
    expect(entscheideBuchAblauf('Sprecher 1: Guten Tag. '.repeat(20_000), 10_000)).toMatchObject({ buchAblauf: false, grund: 'keine_seitenmarker', zeichen: 0 })
  })
})

describe('bereiteBuchAufrufVor', () => {
  const ereignisse: Array<{ name: string; attributes?: Record<string, unknown> }> = []
  const repo = { traceAddEvent: async (_id: string, e: { name: string; attributes?: Record<string, unknown> }) => { ereignisse.push(e) } }
  const args = (vorlage: string, transkript: string) => ({
    ctx: { jobId: 'j1' }, repo, vorlage, transkript, lang: 'de', kontext: {},
  }) as unknown as Parameters<typeof bereiteBuchAufrufVor>[0]

  it('ohne Schalter: bisheriger Weg, keine Entscheidung im Trace', async () => {
    ereignisse.length = 0
    expect(await bereiteBuchAufrufVor(args('---\ntitle: {{title|T}}\n---', LANGES_BUCH))).toEqual({ an: false, buchVorlage: false })
    expect(ereignisse).toEqual([])
  })

  it('mit Schalter, kurzes Dokument: ein Aufruf, Grund im Trace, kein Modellaufruf', async () => {
    ereignisse.length = 0
    const r = await bereiteBuchAufrufVor(args('---\nchapters_from_source: true\ntitle: {{title|T}}\n---', BUCH_TRANSKRIPT))
    expect(r).toEqual({ an: false, buchVorlage: true })
    expect(ereignisse[0]).toMatchObject({ name: 'buch_ablauf_entscheidung', attributes: { buchAblauf: false, grund: 'passt_in_ein_fenster', fensterZeichen: 200_000 } })
    expect(runTemplateTransform).not.toHaveBeenCalled()
  })

  it('die Fenstergroesse der Vorlage gilt auch fuer die Weiche', async () => {
    ereignisse.length = 0
    await bereiteBuchAufrufVor(args('---\nchapters_from_source: true\nchapters_window_chars: 500000\n---', LANGES_BUCH)).catch(() => undefined)
    expect(ereignisse[0].attributes).toMatchObject({ grund: 'passt_in_ein_fenster', fensterZeichen: 500_000, fensterAusVorlage: true })
  })
})
