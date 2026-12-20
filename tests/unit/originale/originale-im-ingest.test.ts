/**
 * Welle Q2 im Ingest: Lesersicht, zurueckgehaltene Anhaenge, N7 mit Bestandsschutz.
 */
import { describe, it, expect } from 'vitest'
import { originaleImIngest, originalPdfHochladen, wendeOriginaleAufLesersichtAn } from '@/lib/ingestion/originale-im-ingest'
import { originaleBefundeDerLibrary, originaleBefundeDerSeite } from '@/lib/originale/originale-befunde-seite'

const URL_ORIGINAL = 'https://example.org/dekret.pdf'

describe('originaleImIngest', () => {
  it('ohne Einstellung: Lesersicht unveraendert, alles wie vor Q2', () => {
    const o = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
    const doc: Record<string, unknown> = { attachments_url: ['Flyer.pdf'], title: 'A' }
    expect(wendeOriginaleAufLesersichtAn(doc, o)).toEqual([])
    expect(doc).toEqual({ attachments_url: ['Flyer.pdf'], title: 'A' })
    expect(o.originalKopie).toBe(true)
    expect(o.seitenbilder).toBe(true)
    expect(o.befunde).toEqual([])
  })

  it('process_only + link: keine Kopie, keine Seitenbilder, Link zum Original, Anhaenge zurueckgehalten', () => {
    const o = originaleImIngest({
      libraryConfig: { originalStorage: 'process_only', originalDisplay: 'link' },
      meta: { original_url: URL_ORIGINAL }, freigabe: 'oeffentlich', wo: 'a',
    })
    expect(o).toMatchObject({ originalKopie: false, seitenbilder: false, link: URL_ORIGINAL, befunde: [] })
    const doc: Record<string, unknown> = {
      attachments_url: ['Anhang.pdf', 'https://example.org/b.pdf'], attachments_names: ['Anhang.pdf', 'b.pdf'],
    }
    expect(wendeOriginaleAufLesersichtAn(doc, o)).toEqual(['Anhang.pdf'])
    expect(doc).toEqual({ original_display: 'link', attachments_url: ['https://example.org/b.pdf'], attachments_names: ['b.pdf'] })
  })

  it('Ueberschreibung none an der Datei: kein Link, Lesersicht traegt none', () => {
    const o = originaleImIngest({
      libraryConfig: { originalDisplay: 'link' }, meta: { original_url: URL_ORIGINAL, original_display: 'none' }, freigabe: 'oeffentlich', wo: 'a',
    })
    expect(o.link).toBeNull()
    const doc: Record<string, unknown> = {}
    wendeOriginaleAufLesersichtAn(doc, o)
    expect(doc.original_display).toBe('none')
  })

  it('Befunde: process_only + copy, link ohne Adresse', () => {
    expect(originaleImIngest({ libraryConfig: { originalStorage: 'process_only' }, meta: {}, freigabe: 'oeffentlich', wo: 'a' }).befunde)
      .toHaveLength(1)
    expect(originaleImIngest({ libraryConfig: { originalDisplay: 'link' }, meta: {}, freigabe: 'oeffentlich', wo: 'a' }).befunde[0])
      .toMatch(/kein original_url/)
  })

  it('intern: Lesersicht der Anhaenge regelt publiziereInterneMedien (unveraendert)', () => {
    const o = originaleImIngest({ libraryConfig: { originalDisplay: 'none' }, meta: {}, freigabe: 'intern', wo: 'a' })
    const doc: Record<string, unknown> = { attachments_url: ['Flyer.pdf'] }
    expect(wendeOriginaleAufLesersichtAn(doc, o)).toEqual([])
    expect(doc.attachments_url).toEqual(['Flyer.pdf'])
  })

  it('ungueltiger Wert: Fehler', () => {
    expect(() => originaleImIngest({ libraryConfig: {}, meta: { original_storage: 'ja' }, freigabe: 'oeffentlich', wo: 'a' })).toThrow()
  })
})

describe('originalPdfHochladen (N7)', () => {
  const vorgabe = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
  it('ohne url und ohne Einstellung: hochladen wie bisher', () => {
    expect(originalPdfHochladen({ originale: vorgabe, url: undefined })).toEqual({ hochladen: true, hinweis: null })
  })
  it('Bestandsschutz: url gesetzt, nichts eingestellt → kein Upload, mit Hinweis', () => {
    const r = originalPdfHochladen({ originale: vorgabe, url: 'https://anderswo.org/a.pdf' })
    expect(r.hochladen).toBe(false)
    expect(r.hinweis).toMatch(/Bestandsregel/)
  })
  it('url gesetzt und copy ausdruecklich: hochladen (Hintertuer geschlossen)', () => {
    const o = originaleImIngest({ libraryConfig: undefined, meta: { original_display: 'copy' }, freigabe: 'oeffentlich', wo: 'a' })
    expect(originalPdfHochladen({ originale: o, url: 'https://anderswo.org/a.pdf' }).hochladen).toBe(true)
  })
  it('link: nie hochladen, auch ohne url', () => {
    const o = originaleImIngest({ libraryConfig: { originalDisplay: 'link' }, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
    expect(originalPdfHochladen({ originale: o, url: undefined }).hochladen).toBe(false)
  })
  it('intern: nie hochladen', () => {
    const o = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'intern', wo: 'a' })
    expect(originalPdfHochladen({ originale: o, url: undefined }).hochladen).toBe(false)
  })
})

describe('Befunde fuer seite_pruefen (Welle Q2)', () => {
  it('Library: process_only + copy ist ein Widerspruch, keep + link nicht', () => {
    expect(originaleBefundeDerLibrary({ originalStorage: 'process_only', originalDisplay: 'copy' })).toHaveLength(1)
    expect(originaleBefundeDerLibrary({ originalStorage: 'process_only' })).toHaveLength(1)
    expect(originaleBefundeDerLibrary({ originalDisplay: 'link' })).toEqual([])
    expect(originaleBefundeDerLibrary(undefined)).toEqual([])
  })

  it('Seite: link ohne original_url ist ein Befund, bei intern nicht (O-Q6)', () => {
    const lib = { originalStorage: 'process_only', originalDisplay: 'link' }
    expect(originaleBefundeDerSeite({ libraryConfig: lib, docMetaJson: { original_display: 'link' }, wo: 'a.md' })).toHaveLength(1)
    expect(originaleBefundeDerSeite({ libraryConfig: lib, docMetaJson: { original_display: 'link', freigabe: 'intern' }, wo: 'a.md' })).toEqual([])
    expect(originaleBefundeDerSeite({ libraryConfig: lib, docMetaJson: { original_url: 'https://example.org/a.pdf' }, wo: 'a.md' })).toEqual([])
  })

  it('Seite: ungueltiger Wert wird Befund statt Abbruch', () => {
    const b = originaleBefundeDerSeite({ libraryConfig: undefined, docMetaJson: { original_storage: 'behalten' }, wo: 'a.md' })
    expect(b).toHaveLength(1)
    expect(b[0]).toContain('behalten')
  })
})
