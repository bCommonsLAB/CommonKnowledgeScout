/**
 * Fehler der Dienste hinter dem Secretary für Anwender lesbar (Befund E1a).
 */
import { describe, it, expect } from 'vitest'
import { fehlerFuerAnwender } from '@/lib/external-jobs/fehler-fuer-anwender'

const MISTRAL_402 = 'Secretary Job job-1 fehlgeschlagen: 402 Client Error: Payment Required for url: https://api.mistral.ai/v1/ocr'

describe('fehlerFuerAnwender', () => {
  it('kein Guthaben bei Mistral: Satz für Anwender, Rohtext bleibt dahinter', () => {
    const text = fehlerFuerAnwender(MISTRAL_402)
    expect(text).toMatch(/^Hinweis: Der Dienst Mistral hat kein Guthaben mehr oder sein Ausgabenlimit ist erreicht/)
    expect(text).toContain('Betreiber des Secretary')
    expect(text).toContain(`(Technisch: ${MISTRAL_402})`)
  })

  it('Kontingent erschöpft (429) ohne erkennbaren Dienst', () => {
    expect(fehlerFuerAnwender('429 Too Many Requests')).toMatch(/^Hinweis: Ein Dienst des Secretary ist ausgelastet/)
  })

  it('401 ohne Dienst-Adresse: Schlüssel des Secretary prüfen', () => {
    expect(fehlerFuerAnwender('Secretary antwortete 401 Unauthorized')).toContain('Verbindung testen')
  })

  it('401 eines Dienstes: Betreiber, nicht die eigenen Einstellungen', () => {
    const text = fehlerFuerAnwender('401 Client Error: Unauthorized for url: https://api.openai.com/v1/audio')
    expect(text).toContain('Der Dienst OpenAI lehnt den Zugang des Secretary ab')
  })

  it('unbekannte Meldung bleibt unverändert, nichts geraten', () => {
    expect(fehlerFuerAnwender('Datei nicht gefunden')).toBe('Datei nicht gefunden')
  })

  it('schon übersetzte Meldung wird nicht doppelt übersetzt', () => {
    const einmal = fehlerFuerAnwender(MISTRAL_402)
    expect(fehlerFuerAnwender(einmal)).toBe(einmal)
  })
})
