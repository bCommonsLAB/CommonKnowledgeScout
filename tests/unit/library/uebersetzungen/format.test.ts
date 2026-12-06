/**
 * Format der Uebersetzungs-Datei: aus docMetaJson lesen, zurueckschreiben,
 * serialisieren, lesen und abweisen (Contract uebersetzungen-datei-format).
 */
import { describe, expect, it } from 'vitest'
import {
  UEBERSETZUNGEN_FORMAT, UEBERSETZUNGEN_VERSION, UebersetzungenDateiFehler, docMetaPatchAusSprachen,
  leseUebersetzungenDatei, serialisiereUebersetzungenDatei, sprachenAusDocMeta, uebersetzungenGleich,
  type UebersetzungenDatei,
} from '@/lib/library/uebersetzungen/format'
import { bewahreUebersetzungen } from '@/lib/ingestion/uebersetzungen-bewahren'

const DOC_META = {
  title: 'Vortrag',
  translations: { gallery: { en: { title: 'Talk' }, it: { title: 'Conferenza' } }, detail: { en: { markdown: 'Text' } } },
  translationStatus: { en: 'done', it: 'failed', fr: 'pending' },
  translationErrors: { it: 'Zeitueberschreitung' },
  translationMachine: { en: { title: 'Talk!' } },
  translationSource: { en: { mode: 'heading', fields: { title: 'abc' }, sections: [] } },
  translationOverrides: { en: { fields: { title: { value: 'Talk', sourceHash: 'abc', by: 'x', at: 't' } }, sections: [] } },
}

function datei(aenderung: Partial<UebersetzungenDatei> = {}): UebersetzungenDatei {
  return {
    format: UEBERSETZUNGEN_FORMAT, formatVersion: UEBERSETZUNGEN_VERSION, geschriebenAm: '2026-12-05T10:00:00.000Z',
    twin: { art: 'transformation', vorlage: 'session-de', sprache: 'de' }, sprachen: sprachenAusDocMeta(DOC_META), ...aenderung,
  }
}

describe('sprachenAusDocMeta', () => {
  it('sammelt je Sprache alle Felder, pending reist nicht', () => {
    const sprachen = sprachenAusDocMeta(DOC_META)
    expect(Object.keys(sprachen).sort()).toEqual(['en', 'it'])
    expect(sprachen.en).toMatchObject({ status: 'done', galerie: { title: 'Talk' }, detail: { markdown: 'Text' }, maschinell: { title: 'Talk!' } })
    expect(sprachen.en.korrekturen).toEqual(DOC_META.translationOverrides.en)
    expect(sprachen.it).toEqual({ status: 'failed', fehler: 'Zeitueberschreitung', galerie: { title: 'Conferenza' } })
  })

  it('ohne Uebersetzungen: keine Sprachen', () => {
    expect(sprachenAusDocMeta({ title: 'x' })).toEqual({})
  })
})

describe('docMetaPatchAusSprachen', () => {
  it('stellt die Felder wieder her, wie sie in docMetaJson standen (ohne pending)', () => {
    const { set, unset } = docMetaPatchAusSprachen(sprachenAusDocMeta(DOC_META))
    expect(set.translations).toEqual(DOC_META.translations)
    expect(set.translationStatus).toEqual({ en: 'done', it: 'failed' })
    expect(set.translationErrors).toEqual(DOC_META.translationErrors)
    expect(set.translationOverrides).toEqual(DOC_META.translationOverrides)
    expect(unset).toEqual([])
  })

  it('ohne Sprachen: alle Wurzeln entfernen', () => {
    const { set, unset } = docMetaPatchAusSprachen({})
    expect(set).toEqual({})
    expect(unset.sort()).toEqual(['translationErrors', 'translationMachine', 'translationOverrides', 'translationSource', 'translationStatus', 'translations'])
  })
})

describe('lesen und schreiben', () => {
  it('liest, was es schreibt', () => {
    const gelesen = leseUebersetzungenDatei(serialisiereUebersetzungenDatei(datei()))
    expect(gelesen).toEqual(datei())
    expect(uebersetzungenGleich(gelesen, datei({ geschriebenAm: '2027-01-01T00:00:00.000Z' }))).toBe(true)
  })

  it('erkennt Abweichungen in Twin und Sprachen, nicht in der Reihenfolge der Schluessel', () => {
    const a = datei()
    const umgestellt = datei({ sprachen: { it: a.sprachen.it, en: a.sprachen.en } })
    expect(uebersetzungenGleich(a, umgestellt)).toBe(true)
    expect(uebersetzungenGleich(a, datei({ twin: { art: 'transformation', vorlage: 'artikel-de', sprache: 'de' } }))).toBe(false)
    expect(uebersetzungenGleich(a, datei({ sprachen: { en: a.sprachen.en } }))).toBe(false)
  })

  it.each([
    ['kein JSON', '{'],
    ['falsches Format', JSON.stringify({ ...datei(), format: 'x' })],
    ['neuere Version', JSON.stringify({ ...datei(), formatVersion: UEBERSETZUNGEN_VERSION + 1 })],
    ['Twin ohne Vorlage', JSON.stringify({ ...datei(), twin: { art: 'transformation', sprache: 'de' } })],
    ['unbekannter Status', JSON.stringify({ ...datei(), sprachen: { en: { status: 'pending' } } })],
    ['kein Sprachkuerzel', JSON.stringify({ ...datei(), sprachen: { Englisch: {} } })],
    ['Feld kein Objekt', JSON.stringify({ ...datei(), sprachen: { en: { galerie: 'x' } } })],
  ])('weist ab: %s', (_, text) => {
    expect(() => leseUebersetzungenDatei(text)).toThrow(UebersetzungenDateiFehler)
  })
})

describe('bewahreUebersetzungen (Ingest)', () => {
  it('uebernimmt fehlende Felder vom bisherigen Meta-Dokument', () => {
    const neu: Record<string, unknown> = { title: 'Neu' }
    bewahreUebersetzungen(neu, DOC_META)
    expect(neu.translations).toBe(DOC_META.translations)
    expect(neu.translationOverrides).toBe(DOC_META.translationOverrides)
    expect(neu.title).toBe('Neu')
  })

  it('ueberschreibt nicht, was das neue Meta-Dokument traegt', () => {
    const eigene = { gallery: {} }
    const neu: Record<string, unknown> = { translations: eigene }
    bewahreUebersetzungen(neu, DOC_META)
    expect(neu.translations).toBe(eigene)
  })
})
