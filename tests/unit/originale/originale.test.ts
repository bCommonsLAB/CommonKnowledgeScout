/**
 * Welle Q2: zwei Einstellungen, Datei vor Library vor Vorgabe, eine Entscheidung
 * fuer den Web-Speicher, Befunde laut statt still (Konzept v6 §2, O-Q2, O-Q7).
 */
import { describe, it, expect } from 'vitest'
import {
  OriginalEinstellungFehler,
  originalEinstellungen,
  pruefeOriginalLibraryConfig,
  type OriginalEinstellungen,
} from '@/lib/originale/originale'
import {
  darfCoverInWebSpeicher,
  darfOriginalInWebSpeicher,
  darfSeitenbilderInWebSpeicher,
  linkZumOriginal,
  originalBefunde,
  tonspurHinweis,
  HINWEIS_TONSPUR_ABGELEGT,
} from '@/lib/originale/ablage-entscheidung'
import { originaleSicht, wendeOriginaleAn } from '@/lib/mcp/konfiguration-originale'

function e(storage: 'keep' | 'process_only', display: 'link' | 'copy' | 'none'): OriginalEinstellungen {
  return { storage: { wert: storage, herkunft: 'library' }, display: { wert: display, herkunft: 'library' } }
}

describe('originalEinstellungen', () => {
  it('ohne Einstellung: dokumentierte Vorgabe keep/copy, Herkunft vorgabe', () => {
    const r = originalEinstellungen({ libraryConfig: undefined, frontmatter: [], wo: 'a.md' })
    expect(r).toEqual({ storage: { wert: 'keep', herkunft: 'vorgabe' }, display: { wert: 'copy', herkunft: 'vorgabe' } })
  })

  it('Library vor Vorgabe, Datei vor Library — auch lockerer (O-Q7)', () => {
    const r = originalEinstellungen({
      libraryConfig: { originalStorage: 'process_only', originalDisplay: 'none' },
      frontmatter: [{ original_display: 'copy' }],
      wo: 'a.md',
    })
    expect(r.storage).toEqual({ wert: 'process_only', herkunft: 'library' })
    expect(r.display).toEqual({ wert: 'copy', herkunft: 'datei' })
  })

  it('gleiche Werte in mehreren Frontmattern sind kein Widerspruch', () => {
    const r = originalEinstellungen({ libraryConfig: {}, frontmatter: [{ original_display: 'none' }, { original_display: 'none' }], wo: 'a.md' })
    expect(r.display).toEqual({ wert: 'none', herkunft: 'datei' })
  })

  it('widerspruechliche Frontmatter: Fehler, kein stilles Waehlen', () => {
    expect(() => originalEinstellungen({ libraryConfig: {}, frontmatter: [{ original_display: 'none' }, { original_display: 'link' }], wo: 'a.md' }))
      .toThrow(/widerspricht sich/)
  })

  it('ungueltiger Wert in Datei oder Library: Fehler', () => {
    expect(() => originalEinstellungen({ libraryConfig: {}, frontmatter: [{ original_storage: 'loeschen' }], wo: 'a.md' }))
      .toThrow(OriginalEinstellungFehler)
    expect(() => originalEinstellungen({ libraryConfig: { originalDisplay: 'kopie' }, frontmatter: [], wo: 'a.md' }))
      .toThrow(/original_display/)
    expect(() => pruefeOriginalLibraryConfig({ originalStorage: 'irgendwas' }, 'config')).toThrow(/config.originalStorage/)
    expect(() => pruefeOriginalLibraryConfig({}, 'config')).not.toThrow()
  })
})

describe('Entscheidung Web-Speicher', () => {
  it('ohne Einstellung = darfInMedienablage (Bestand unveraendert)', () => {
    const vorgabe = originalEinstellungen({ libraryConfig: undefined, frontmatter: [], wo: 'a' })
    for (const freigabe of ['oeffentlich', 'intern'] as const) {
      const erwartet = freigabe === 'oeffentlich'
      expect(darfOriginalInWebSpeicher({ freigabe, einstellungen: vorgabe })).toBe(erwartet)
      expect(darfSeitenbilderInWebSpeicher({ freigabe, einstellungen: vorgabe })).toBe(erwartet)
      expect(darfCoverInWebSpeicher({ freigabe })).toBe(erwartet)
    }
  })

  it('Kopie nur bei copy UND keep UND oeffentlich', () => {
    expect(darfOriginalInWebSpeicher({ freigabe: 'oeffentlich', einstellungen: e('keep', 'copy') })).toBe(true)
    expect(darfOriginalInWebSpeicher({ freigabe: 'intern', einstellungen: e('keep', 'copy') })).toBe(false)
    expect(darfOriginalInWebSpeicher({ freigabe: 'oeffentlich', einstellungen: e('keep', 'link') })).toBe(false)
    expect(darfOriginalInWebSpeicher({ freigabe: 'oeffentlich', einstellungen: e('keep', 'none') })).toBe(false)
    expect(darfOriginalInWebSpeicher({ freigabe: 'oeffentlich', einstellungen: e('process_only', 'copy') })).toBe(false)
  })

  it('process_only: Cover ja, Seitenbilder nein (O-Q2)', () => {
    expect(darfSeitenbilderInWebSpeicher({ freigabe: 'oeffentlich', einstellungen: e('process_only', 'link') })).toBe(false)
    expect(darfCoverInWebSpeicher({ freigabe: 'oeffentlich' })).toBe(true)
  })

  it('Abweichung copy bei Library-Vorgabe none: mit oeffentlich Kopie, mit intern keine', () => {
    const einstellungen = originalEinstellungen({ libraryConfig: { originalDisplay: 'none' }, frontmatter: [{ original_display: 'copy' }], wo: 'a' })
    expect(darfOriginalInWebSpeicher({ freigabe: 'oeffentlich', einstellungen })).toBe(true)
    expect(darfOriginalInWebSpeicher({ freigabe: 'intern', einstellungen })).toBe(false)
  })
})

describe('Befunde und Link', () => {
  it('process_only + copy: Befund', () => {
    expect(originalBefunde({ einstellungen: e('process_only', 'copy'), originalUrl: null })[0]).toMatch(/keine Kopie/)
  })

  it('link ohne original_url: Befund, kein Link', () => {
    expect(originalBefunde({ einstellungen: e('process_only', 'link'), originalUrl: null })[0]).toMatch(/kein original_url/)
    expect(linkZumOriginal({ einstellungen: e('process_only', 'link'), originalUrl: null })).toBeNull()
  })

  it('link mit Adresse: Link, kein Befund; bei copy/none kein Link', () => {
    const url = 'https://example.org/a.pdf'
    expect(originalBefunde({ einstellungen: e('process_only', 'link'), originalUrl: url })).toEqual([])
    expect(linkZumOriginal({ einstellungen: e('process_only', 'link'), originalUrl: url })).toBe(url)
    expect(linkZumOriginal({ einstellungen: e('keep', 'copy'), originalUrl: url })).toBeNull()
    expect(linkZumOriginal({ einstellungen: e('keep', 'none'), originalUrl: url })).toBeNull()
  })
})

describe('Bruecke: Bereich originale', () => {
  it('liest gespeichert, gilt und Herkunft', () => {
    const s = originaleSicht({ originalDisplay: 'link' })
    expect(s.originalStorage).toMatchObject({ gespeichert: null, gilt: 'keep', herkunft: 'vorgabe' })
    expect(s.originalDisplay).toMatchObject({ gespeichert: 'link', gilt: 'link', herkunft: 'library' })
  })

  it('setzt, entfernt mit "" und weist Unbekanntes ab', () => {
    expect(wendeOriginaleAn({}, { originalStorage: 'process_only', originalDisplay: 'link' }))
      .toEqual({ originalStorage: 'process_only', originalDisplay: 'link', geaendert: ['originale.originalStorage', 'originale.originalDisplay'] })
    expect(wendeOriginaleAn({ originalDisplay: 'link' }, { originalDisplay: '' }))
      .toEqual({ originalStorage: undefined, originalDisplay: undefined, geaendert: ['originale.originalDisplay'] })
    expect(wendeOriginaleAn({ originalDisplay: 'link' }, { originalDisplay: 'link' }).geaendert).toEqual([])
    expect(() => wendeOriginaleAn({}, { originalDisplay: 'kopie' })).toThrow(/original_display/)
  })
})

describe('tonspurHinweis (Welle Q2, O-Q12)', () => {
  const e = (storage: 'keep' | 'process_only') => originalEinstellungen({ libraryConfig: { originalStorage: storage }, frontmatter: [], wo: 'test' })
  it('process_only und Tonspur im Ordner: Hinweis', () => {
    expect(tonspurHinweis({ einstellungen: e('process_only'), tonspurAbgelegt: true })).toBe(HINWEIS_TONSPUR_ABGELEGT)
  })
  it('keep oder ohne Tonspur: kein Hinweis', () => {
    expect(tonspurHinweis({ einstellungen: e('keep'), tonspurAbgelegt: true })).toBeUndefined()
    expect(tonspurHinweis({ einstellungen: e('process_only'), tonspurAbgelegt: false })).toBeUndefined()
  })
})
