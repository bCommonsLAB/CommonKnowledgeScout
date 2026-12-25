/**
 * Stufe 2 (ADR 0015): library.json in die Library uebernehmen — die Datei
 * gewinnt, Kennung und Geheimnisse der Instanz bleiben, nichts geht still verloren.
 */
import { describe, expect, it } from 'vitest'
import { einstellungenAusDatei } from '@/lib/library/einstellungen-aus-datei'
import { baueLibraryDatei } from '@/lib/library/library-datei-format'
import type { Library } from '@/types/library'

function library(config: Record<string, unknown>, label = 'Alt'): Library {
  return { id: 'hier', label, type: 'local', path: '/x', isEnabled: true, transcription: 'shadowTwin', config } as unknown as Library
}

describe('einstellungenAusDatei', () => {
  it('ist ohne Abweichung leer', () => {
    const lib = library({ chat: { placeholder: 'Frag' } })
    expect(einstellungenAusDatei(lib, baueLibraryDatei(lib)).abweichend).toEqual([])
  })

  it('uebernimmt die Datei, behaelt Kennung, Speicher und Geheimnisse der Instanz', () => {
    const instanz = library({ secretaryService: { apiUrl: 'a', apiKey: 'geheim', useCustomConfig: true }, chat: { placeholder: 'Alt' } })
    const datei = baueLibraryDatei(library({ secretaryService: { apiUrl: 'b', apiKey: '', useCustomConfig: true }, chat: { placeholder: 'Neu' } }, 'Neu'))
    datei.library.id = 'dort'
    const u = einstellungenAusDatei(instanz, datei)
    expect(u.library).toMatchObject({ id: 'hier', label: 'Neu', type: 'local', path: '/x' })
    expect(u.library.config).toMatchObject({ secretaryService: { apiUrl: 'b', apiKey: 'geheim', useCustomConfig: true }, chat: { placeholder: 'Neu' } })
    expect(u.geheimnisseBehalten).toEqual(['config.secretaryService.apiKey'])
    expect(u.fremdeKennung).toBe('dort')
    expect(u.abweichend).toEqual(expect.arrayContaining(['id', 'label', 'config.chat']))
  })

  it('behaelt die Transkript-Ablage der Instanz, wenn die Datei keine nennt', () => {
    const datei = baueLibraryDatei({ ...library({}, 'Neu'), transcription: undefined } as unknown as Library)
    expect(einstellungenAusDatei({ ...library({}), transcription: 'db' }, datei).library.transcription).toBe('db')
  })

  it('meldet Geheimnisse ohne Platz und schaltet eine eigene Verbindung ohne Geheimnis aus', () => {
    const instanz = library({ publicPublishing: { apiKey: 'k' } })
    const datei = baueLibraryDatei(library({ ingestionStorage: { useCustomConfig: true, containerName: 'c' } }))
    const u = einstellungenAusDatei(instanz, datei)
    expect(u.geheimnisseOhnePlatz).toEqual(['config.publicPublishing.apiKey'])
    expect(u.verbindungenAus).toEqual(['config.ingestionStorage'])
    expect(u.library.config?.ingestionStorage).toMatchObject({ useCustomConfig: false, containerName: 'c' })
  })

  // Befund der Probe 05.12.2026: Die Sammlung des Originals reiste mit, die neue Library schrieb in dessen Index.
  it('behaelt die Index-Sammlung der Instanz und meldet die abweichende der Datei', () => {
    const instanz = library({ chat: { vectorStore: { collectionName: 'doc_meta__hier' } } })
    const datei = baueLibraryDatei(library({ chat: { placeholder: 'Neu', vectorStore: { collectionName: 'doc_meta__dort' } } }))
    const u = einstellungenAusDatei(instanz, datei)
    expect(u.library.config?.chat).toMatchObject({ placeholder: 'Neu', vectorStore: { collectionName: 'doc_meta__hier' } })
    expect(u.vektorSammlung).toBe('doc_meta__hier')
    expect(u.vektorSammlungDerDatei).toBe('doc_meta__dort')
  })

  it('gibt einer Instanz ohne Sammlung den Namen aus ihrer eigenen Kennung', () => {
    const datei = baueLibraryDatei(library({ chat: { vectorStore: { collectionName: 'doc_meta__dort' } } }))
    const u = einstellungenAusDatei(library({}), datei)
    expect(u.vektorSammlung).toBe('doc_meta__hier')
    expect(u.library.config?.chat).toMatchObject({ vectorStore: { collectionName: 'doc_meta__hier' } })
    expect(u.vektorSammlungDerDatei).toBe('doc_meta__dort')
  })

  it('meldet keine abweichende Sammlung, wenn die Datei dieselbe nennt', () => {
    const lib = library({ chat: { vectorStore: { collectionName: 'doc_meta__hier' } } })
    expect(einstellungenAusDatei(lib, baueLibraryDatei(lib)).vektorSammlungDerDatei).toBeNull()
  })
})
