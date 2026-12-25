/**
 * Library-Datei `.knowledgescout/library.json`: Format (Contract
 * docs/contracts/library-datei-format.md), Schreiben, Lesen, Pruefen.
 */
import { describe, expect, it } from 'vitest'
import {
  LIBRARY_DATEI_FORMAT,
  LIBRARY_DATEI_VERSION,
  LibraryDateiFehler,
  baueLibraryDatei,
  leseLibraryDateiText,
  libraryDateiInhaltGleich,
  serialisiereLibraryDatei,
} from '@/lib/library/library-datei-format'
import { FremdeLibraryDatei, LIBRARY_DATEI_PFAD, leseLibraryDatei, pruefeLibraryDatei, schreibeLibraryDatei } from '@/lib/library/library-datei'
import type { Library } from '@/types/library'
import { speicherDouble } from './speicher-double'

function library(config: Record<string, unknown> = {}): Library {
  return {
    id: 'lib-1', label: 'Beispiel', path: '/srv/daten/beispiel', type: 'local', isEnabled: true, transcription: 'shadowTwin',
    storageConnectionId: 'verbindung-7',
    favorites: [{ id: 'ordner-1', name: 'Projekte', addedAt: '2026-01-01T00:00:00.000Z' }],
    config: {
      secretaryService: { apiUrl: 'https://secretary.example', apiKey: 'geheim-1', template: 'session-de' },
      ingestionStorage: { useCustomConfig: true, connectionString: 'geheim-2', containerName: 'medien' },
      publicPublishing: { slugName: 'beispiel', publicName: 'Beispiel', description: '', isPublic: false, apiKey: 'geheim-3' },
      scanExcludeGlobs: ['temp'],
      ...config,
    },
  } as Library
}

describe('baueLibraryDatei', () => {
  it('traegt Format, Version und Einstellungen — ohne Geheimnisse und ohne Instanz-Angaben', () => {
    const datei = baueLibraryDatei(library(), new Date('2026-12-05T10:00:00.000Z'))
    const text = serialisiereLibraryDatei(datei)
    expect(datei.format).toBe(LIBRARY_DATEI_FORMAT)
    expect(datei.formatVersion).toBe(LIBRARY_DATEI_VERSION)
    expect(datei.geschriebenAm).toBe('2026-12-05T10:00:00.000Z')
    expect(datei.library.config.secretaryService).toEqual({ apiUrl: 'https://secretary.example', template: 'session-de' })
    expect(datei.library.config.ingestionStorage).toEqual({ useCustomConfig: true, containerName: 'medien' })
    expect(datei.library.config.scanExcludeGlobs).toEqual(['temp'])
    for (const verboten of ['geheim-1', 'geheim-2', 'geheim-3', '/srv/daten', 'verbindung-7', 'ordner-1', 'apiKey', 'connectionString']) {
      expect(text).not.toContain(verboten)
    }
  })

  it('bricht ab, wenn ein Feld mit Geheimnis-Namen einen Wert traegt, den die Deny-List nicht kennt', () => {
    expect(() => baueLibraryDatei(library({ neuerDienst: { clientSecret: 'abc' } }))).toThrow(LibraryDateiFehler)
    expect(() => baueLibraryDatei(library({ neuerDienst: { clientSecret: 'abc' } }))).toThrow(/config\.neuerDienst\.clientSecret/)
  })

  it('haelt secretaryService und Zahlenfelder wie maxTokens nicht fuer Geheimnisse', () => {
    const datei = baueLibraryDatei(library({ chat: { maxTokens: 4000 } }))
    expect(datei.library.config.chat).toEqual({ maxTokens: 4000 })
    expect(datei.library.config.secretaryService).toBeDefined()
  })
})

describe('leseLibraryDateiText', () => {
  const gueltig = (): Record<string, unknown> => JSON.parse(serialisiereLibraryDatei(baueLibraryDatei(library()))) as Record<string, unknown>

  it('liest, was baueLibraryDatei schreibt', () => {
    const datei = baueLibraryDatei(library())
    expect(libraryDateiInhaltGleich(leseLibraryDateiText(serialisiereLibraryDatei(datei)), datei)).toBe(true)
  })

  it.each([
    ['kein JSON', '{', /kein gueltiges JSON/],
    ['fremdes Format', JSON.stringify({ ...gueltig(), format: 'anderes' }), /format ist "anderes"/],
    ['Version fehlt', JSON.stringify({ ...gueltig(), formatVersion: undefined }), /formatVersion/],
    ['Version neuer', JSON.stringify({ ...gueltig(), formatVersion: LIBRARY_DATEI_VERSION + 1 }), /neuer als diese Anwendung/],
    ['library fehlt', JSON.stringify({ ...gueltig(), library: undefined }), /library fehlt/],
    ['transcription unbekannt', JSON.stringify({ ...gueltig(), library: { ...(gueltig().library as object), transcription: 'x' } }), /transcription "x"/],
  ])('weist ab: %s', (_name, text, muster) => {
    expect(() => leseLibraryDateiText(text)).toThrow(muster)
  })
  // E16/F1: Mindest-Freigabe — bekannter Wert wird gelesen, unbekannter abgewiesen.
  const mitMindest = (wert: string): string => {
    const g = gueltig()
    const lib = g.library as { config: Record<string, unknown> }
    return JSON.stringify({ ...g, library: { ...lib, config: { ...lib.config, mindestFreigabe: wert } } })
  }

  it('liest mindestFreigabe und weist einen unbekannten Wert ab', () => {
    expect(leseLibraryDateiText(mitMindest('intern')).library.config.mindestFreigabe).toBe('intern')
    expect(() => leseLibraryDateiText(mitMindest('privat'))).toThrow(/mindestFreigabe "privat" ist unbekannt/)
  })

  // Welle Q2: Vorgaben fuer Ablage und Anzeige des Originals — feste Werte.
  const mitOriginal = (felder: Record<string, unknown>): string => {
    const g = gueltig()
    const lib = g.library as { config: Record<string, unknown> }
    return JSON.stringify({ ...g, library: { ...lib, config: { ...lib.config, ...felder } } })
  }

  it('liest originalStorage/originalDisplay und weist unbekannte Werte ab', () => {
    const datei = leseLibraryDateiText(mitOriginal({ originalStorage: 'process_only', originalDisplay: 'link' }))
    expect(datei.library.config.originalStorage).toBe('process_only')
    expect(datei.library.config.originalDisplay).toBe('link')
    expect(() => leseLibraryDateiText(mitOriginal({ originalDisplay: 'kopie' }))).toThrow(/originalDisplay/)
    expect(() => leseLibraryDateiText(mitOriginal({ originalStorage: 'weg' }))).toThrow(/originalStorage/)
  })
})

describe('schreiben, lesen, pruefen im Ordner', () => {
  it('legt Ordner und Datei an, liest sie zurueck und meldet aktuell', async () => {
    const speicher = speicherDouble()
    expect(await pruefeLibraryDatei(speicher, library())).toEqual({ stand: 'fehlt', pfad: LIBRARY_DATEI_PFAD })
    expect(await leseLibraryDatei(speicher)).toBeNull()

    expect((await schreibeLibraryDatei(speicher, library())).aktion).toBe('angelegt')
    expect(speicher.pfade()).toEqual(['.knowledgescout/library.json'])
    expect((await leseLibraryDatei(speicher))?.datei.library.label).toBe('Beispiel')
    expect((await pruefeLibraryDatei(speicher, library())).stand).toBe('aktuell')
  })

  // Befund 26.12.2026: Aeltere Libraries fuehren `transcription` nicht — die App schrieb Dateien, die sie nicht lesen konnte.
  it('schreibt eine Library ohne transcription so, dass sie lesbar bleibt', async () => {
    const speicher = speicherDouble()
    const alt = { ...library(), transcription: undefined } as unknown as Library
    await schreibeLibraryDatei(speicher, alt)
    expect((await leseLibraryDatei(speicher))?.datei.library).not.toHaveProperty('transcription')
    expect((await pruefeLibraryDatei(speicher, alt)).stand).toBe('aktuell')
    expect((await schreibeLibraryDatei(speicher, alt)).aktion).toBe('unveraendert')
  })

  it('laesst die vorhandene Datei stehen, wenn die neue nicht lesbar waere', async () => {
    const speicher = speicherDouble()
    await schreibeLibraryDatei(speicher, library())
    const vorher = speicher.schreibzugriffe
    await expect(schreibeLibraryDatei(speicher, { ...library(), label: '' } as Library)).rejects.toThrow(/label fehlt/)
    expect(speicher.schreibzugriffe).toBe(vorher)
    expect((await leseLibraryDatei(speicher))?.datei.library.label).toBe('Beispiel')
  })

  it('schreibt gleichen Inhalt nicht neu', async () => {
    const speicher = speicherDouble()
    await schreibeLibraryDatei(speicher, library())
    const vorher = speicher.schreibzugriffe
    expect((await schreibeLibraryDatei(speicher, library(), new Date('2030-01-01'))).aktion).toBe('unveraendert')
    expect(speicher.schreibzugriffe).toBe(vorher)
  })

  it('meldet veraltet mit den abweichenden Bereichen und aktualisiert', async () => {
    const speicher = speicherDouble()
    await schreibeLibraryDatei(speicher, library())
    const geaendert = library({ scanExcludeGlobs: ['temp', 'alt'] })
    const stand = await pruefeLibraryDatei(speicher, geaendert)
    expect(stand).toMatchObject({ stand: 'veraltet', abweichend: ['config.scanExcludeGlobs'] })
    expect((await schreibeLibraryDatei(speicher, geaendert)).aktion).toBe('aktualisiert')
    expect((await pruefeLibraryDatei(speicher, geaendert)).stand).toBe('aktuell')
  })

  it('meldet eine nicht lesbare Datei als unlesbar und nennt beim Ersetzen den Grund', async () => {
    const speicher = speicherDouble()
    speicher.lege(LIBRARY_DATEI_PFAD, '{ kaputt')
    await expect(leseLibraryDatei(speicher)).rejects.toThrow(LibraryDateiFehler)
    expect((await pruefeLibraryDatei(speicher, library())).stand).toBe('unlesbar')
    const ergebnis = await schreibeLibraryDatei(speicher, library())
    expect(ergebnis.aktion).toBe('aktualisiert')
    expect(ergebnis.ersetztUnlesbar).toMatch(/kein gueltiges JSON/)
  })

  it('ueberschreibt die Datei einer anderen Library nicht (neue Library auf bestehendem Ordner)', async () => {
    const speicher = speicherDouble()
    await schreibeLibraryDatei(speicher, library())
    const neu = { ...library(), id: 'lib-neu', label: 'Leer' } as Library
    expect(await pruefeLibraryDatei(speicher, neu)).toMatchObject({ stand: 'fremd', dateiKennung: 'lib-1' })
    const vorher = speicher.schreibzugriffe
    await expect(schreibeLibraryDatei(speicher, neu)).rejects.toThrow(FremdeLibraryDatei)
    expect(speicher.schreibzugriffe).toBe(vorher)
    expect((await leseLibraryDatei(speicher))?.datei.library.label).toBe('Beispiel')
  })

  it('uebernimmt die Datei einer anderen Library nur ausdruecklich', async () => {
    const speicher = speicherDouble()
    await schreibeLibraryDatei(speicher, library())
    const neu = { ...library(), id: 'lib-neu' } as Library
    const ergebnis = await schreibeLibraryDatei(speicher, neu, new Date(), { fremdeUebernehmen: true })
    expect(ergebnis).toMatchObject({ aktion: 'aktualisiert', fremdeUebernommen: 'lib-1' })
    expect((await pruefeLibraryDatei(speicher, neu)).stand).toBe('aktuell')
  })

  it('reicht einen Speicherfehler durch, statt ihn als Befund ueber die Datei auszugeben', async () => {
    const speicher = speicherDouble()
    speicher.listItemsById = async () => { throw new Error('Speicher nicht verbunden') }
    await expect(pruefeLibraryDatei(speicher, library())).rejects.toThrow('Speicher nicht verbunden')
  })
})
