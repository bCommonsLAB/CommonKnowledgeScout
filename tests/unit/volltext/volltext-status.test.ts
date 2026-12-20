/**
 * @fileoverview `fulltext_status` im Frontmatter der Datei: nur die eigenen
 * Zeilen aendern sich, Body und fremde Zeilen bleiben Byte fuer Byte.
 */

import { describe, it, expect } from 'vitest'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { setzeVolltextStatus } from '@/lib/volltext/volltext-status'

const DATEI = [
  '---',
  'title: Hitzeschutzplan',
  'source: Climate Policy Radar',
  "source_url: 'https://example.org/eintrag'",
  'original_url: https://example.org/plan.pdf',
  'sources:',
  '  - url: https://example.org/plan.pdf',
  '    role: Main',
  'fulltext_status: not-requested',
  '---',
  '',
  '# Body bleibt',
  'mit "Anfuehrung" und \\ Backslash',
  '',
].join('\n')

function ohneStatusZeilen(text: string): string {
  return text.split('\n').filter((z) => !z.startsWith('fulltext_status:') && !z.startsWith('fulltext_error:')).join('\n')
}

describe('setzeVolltextStatus', () => {
  it('setzt requested und laesst alles andere byte-gleich', () => {
    const neu = setzeVolltextStatus(DATEI, 'requested')
    expect(neu).toContain('fulltext_status: requested')
    expect(ohneStatusZeilen(neu)).toBe(ohneStatusZeilen(DATEI))
    expect(neu.split('\n').length).toBe(DATEI.split('\n').length)
  })

  it('failed setzt Grund einzeilig, done entfernt ihn wieder', () => {
    const gescheitert = setzeVolltextStatus(DATEI, 'failed', 'html_statt_datei:\nHTML-Seite statt Datei')
    const meta = parseFrontmatter(gescheitert).meta
    expect(meta.fulltext_status).toBe('failed')
    expect(meta.fulltext_error).toBe('html_statt_datei: HTML-Seite statt Datei')
    // Gueltiges YAML: der Grund mit ": " steht gequotet in der Datei
    expect(gescheitert).toContain('fulltext_error: "html_statt_datei: HTML-Seite statt Datei"')
    expect(ohneStatusZeilen(gescheitert)).toBe(ohneStatusZeilen(DATEI))

    const fertig = setzeVolltextStatus(gescheitert, 'done')
    expect(fertig).not.toContain('fulltext_error')
    expect(parseFrontmatter(fertig).meta.fulltext_status).toBe('done')
    expect(fertig).toBe(DATEI.replace('fulltext_status: not-requested', 'fulltext_status: done'))
  })

  it('ergaenzt das Feld, wenn es fehlt, ohne den Body zu beruehren', () => {
    const ohne = DATEI.replace('fulltext_status: not-requested\n', '')
    const neu = setzeVolltextStatus(ohne, 'done')
    expect(ohneStatusZeilen(neu)).toBe(ohne)
    expect(parseFrontmatter(neu).meta.fulltext_status).toBe('done')
  })

  it('entfernt eine Fehlerzeile am Blockende sauber', () => {
    const mitFehlerAmEnde = DATEI.replace('fulltext_status: not-requested', 'fulltext_status: failed\nfulltext_error: leer')
    const neu = setzeVolltextStatus(mitFehlerAmEnde, 'requested')
    expect(neu).toBe(DATEI.replace('fulltext_status: not-requested', 'fulltext_status: requested'))
  })

  it('ist idempotent', () => {
    const einmal = setzeVolltextStatus(DATEI, 'failed', 'leer')
    expect(setzeVolltextStatus(einmal, 'failed', 'leer')).toBe(einmal)
  })

  it('CRLF-Dateien behalten ihr Zeilenende', () => {
    const crlf = DATEI.replace(/\n/g, '\r\n')
    const neu = setzeVolltextStatus(setzeVolltextStatus(crlf, 'failed', 'x'), 'done')
    expect(neu).toBe(crlf.replace('fulltext_status: not-requested', 'fulltext_status: done'))
  })

  it('failed ohne Grund und Grund an done sind Fehler', () => {
    expect(() => setzeVolltextStatus(DATEI, 'failed')).toThrow(/Grund/)
    expect(() => setzeVolltextStatus(DATEI, 'failed', '   ')).toThrow(/Grund/)
    expect(() => setzeVolltextStatus(DATEI, 'done', 'x')).toThrow(/nur zu failed/)
    expect(() => setzeVolltextStatus(DATEI, 'fertig' as 'done')).toThrow(/unbekannt/)
  })
})
