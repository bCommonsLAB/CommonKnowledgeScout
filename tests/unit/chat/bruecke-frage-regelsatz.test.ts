/**
 * frage_stellen mit Regelsatz (Owner 01.12.2026): Welcher Regeltext fuer
 * eine Frage ueber die Bruecke gilt — `antwortregeln`, ein benannter
 * Regelsatz (wie `?rules=<name>` der Website) oder keiner (`baseline`).
 */
import { describe, it, expect, vi } from 'vitest'

// Der Kontext zieht Loader, Mongo und Modell-Repo nach; hier zaehlt nur die reine Wahl.
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: vi.fn() }))
vi.mock('@/lib/chat/golden-set/frage-modell', () => ({ waehleFrageModell: vi.fn() }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionNameForLibrary: vi.fn() }))

import { regeltextFuerFrage } from '@/lib/chat/golden-set/kontext'

const CHAT = {
  antwortregeln: 'Allgemeine Regeln',
  antwortregelnVarianten: { einladung: { text: 'Ein Absatz je Vortrag.', label: 'Vortraege' }, intern: 'Nur Text.' },
}

describe('regeltextFuerFrage', () => {
  it('ohne Angabe gelten die Antwortregeln der Library', () => {
    expect(regeltextFuerFrage(CHAT, { baseline: false })).toBe('Allgemeine Regeln')
    expect(regeltextFuerFrage(CHAT, { baseline: false, regelsatz: '  ' })).toBe('Allgemeine Regeln')
    expect(regeltextFuerFrage({}, { baseline: false })).toBeUndefined()
  })

  it('mit regelsatz gilt der benannte Regelsatz — in beiden Speicherformen', () => {
    expect(regeltextFuerFrage(CHAT, { baseline: false, regelsatz: 'einladung' })).toBe('Ein Absatz je Vortrag.')
    expect(regeltextFuerFrage(CHAT, { baseline: false, regelsatz: ' intern ' })).toBe('Nur Text.')
  })

  it('unbekannter Name wirft mit den vorhandenen Namen — kein Rueckfall auf die Antwortregeln', () => {
    expect(() => regeltextFuerFrage(CHAT, { baseline: false, regelsatz: 'fehlt' })).toThrow(/„fehlt".*vorhanden: einladung, intern/)
  })

  it('baseline misst ohne Regeln; zusammen mit regelsatz ist es ein Widerspruch', () => {
    expect(regeltextFuerFrage(CHAT, { baseline: true })).toBeUndefined()
    expect(() => regeltextFuerFrage(CHAT, { baseline: true, regelsatz: 'einladung' })).toThrow(/schliessen sich aus/)
  })
})
