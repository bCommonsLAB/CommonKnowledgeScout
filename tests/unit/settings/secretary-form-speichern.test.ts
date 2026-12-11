/**
 * Speichern der Verarbeitungs-Einstellungen darf nicht still scheitern
 * (Funktionstest Desktop 11.12.2026, D3d): Die Sprache des Story-Modus
 * ('global' u. a.) ist für die Transformation kein gültiger Wert, und die
 * Seite „Erweitert" zeigt das Feld nicht.
 */
import { describe, it, expect } from 'vitest'
import {
  meldungUngueltigeFelder,
  readSecretaryServiceForm,
  secretaryServiceFormSchema,
} from '@/components/settings/hooks/secretary-service-form-model'
import type { ClientLibrary } from '@/types/library'

type Config = ClientLibrary['config']

describe('Verarbeitungs-Einstellungen speichern', () => {
  it.each(['global', 'it', 'fr'])('Story-Sprache %s macht das Formular nicht ungültig', (sprache) => {
    const config = { chat: { targetLanguage: sprache } } as unknown as Config
    const werte = readSecretaryServiceForm(config)
    expect(werte.targetLanguage).toBe('de')
    expect(secretaryServiceFormSchema.safeParse(werte).success).toBe(true)
  })

  it('eine eigene Zielsprache der Transformation hat Vorrang', () => {
    const config = { chat: { targetLanguage: 'global' }, secretaryService: { targetLanguage: 'en' } } as unknown as Config
    expect(readSecretaryServiceForm(config).targetLanguage).toBe('en')
  })

  it('neue Library mit eigener Verbindung lässt sich speichern', () => {
    const config = { chat: { targetLanguage: 'global' } } as unknown as Config
    const werte = {
      ...readSecretaryServiceForm(config),
      useCustomConfig: true,
      apiUrl: 'https://secretary.example.org/api',
      apiKey: 'beispiel',
    }
    expect(secretaryServiceFormSchema.safeParse(werte).success).toBe(true)
  })

  it('gescheiterte Prüfung nennt das Feld mit Anzeigename', () => {
    const text = meldungUngueltigeFelder({ targetLanguage: { message: 'ungültig' }, apiUrl: {} })
    expect(text).toContain('Zielsprache der Transformation: ungültig')
    expect(text).toContain('API-URL')
    expect(text.startsWith('Nicht gespeichert.')).toBe(true)
  })
})
