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

  it('meldet Geheimnisse ohne Platz und schaltet eine eigene Verbindung ohne Geheimnis aus', () => {
    const instanz = library({ publicPublishing: { apiKey: 'k' } })
    const datei = baueLibraryDatei(library({ ingestionStorage: { useCustomConfig: true, containerName: 'c' } }))
    const u = einstellungenAusDatei(instanz, datei)
    expect(u.geheimnisseOhnePlatz).toEqual(['config.publicPublishing.apiKey'])
    expect(u.verbindungenAus).toEqual(['config.ingestionStorage'])
    expect(u.library.config?.ingestionStorage).toMatchObject({ useCustomConfig: false, containerName: 'c' })
  })
})
