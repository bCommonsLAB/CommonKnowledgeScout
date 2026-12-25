/**
 * Grundregel „Standpunkte" (Owner 26.12.2026): Ohne Library-Regeln stellt die Antwort die
 * Standpunkte nebeneinander; mit Regeln gelten allein diese. Die Laengenvorgabe darf nicht
 * daneben eine Zusammenfassung verlangen.
 */
import { describe, it, expect } from 'vitest'
import { buildChatMessages, buildTOCMessages, styleInstruction } from '@/lib/chat/common/prompt'
import { STANDPUNKTE_ERINNERUNG, STANDPUNKTE_REGEL } from '@/lib/chat/common/standpunkte'
import { rekonstruierePrompt } from '@/lib/chat/prompt-rekonstruktion'

const prompt = (antwortregeln?: string) => buildChatMessages('Frage?', [], 'mittel', { targetLanguage: 'de', antwortregeln }).map((m) => m.content).join('\n')

describe('Grundregel „Standpunkte"', () => {
  it('ohne Regeln (auch leere): Regel in der System-Message, Erinnerung nach den Quellen', () => {
    for (const regeln of [undefined, '', '   ']) {
      const [system, user] = buildChatMessages('Frage?', [], 'mittel', { targetLanguage: 'de', antwortregeln: regeln })
      expect(system.content).toContain(STANDPUNKTE_REGEL)
      expect(user.content.indexOf(STANDPUNKTE_ERINNERUNG)).toBeGreaterThan(user.content.indexOf('Sources:'))
    }
  })

  it('mit Regeln: weder Regel noch Erinnerung', () => {
    expect(prompt('Ein Absatz je Dokument.')).not.toContain(STANDPUNKTE_REGEL)
    expect(prompt('Ein Absatz je Dokument.')).not.toContain(STANDPUNKTE_ERINNERUNG)
  })

  it('keine Laenge verlangt eine Zusammenfassung', () => {
    for (const laenge of ['kurz', 'mittel', 'ausführlich', 'unbegrenzt'] as const) expect(styleInstruction(laenge)).not.toMatch(/summary|synthesi/i)
  })

  // Befund der Probefragen 25.12.2026: „ein Beitrag" statt des Veranstalters, ergaenzte Bedingung im Zitat, Zahl ohne Herkunft, Abschnitt nach dem Offenen.
  it('verlangt Namen, unveraenderte Aussagen, Zahlen mit Herkunft und das Offene am Schluss', () => {
    for (const teil of [/Name who holds a view/, /do not soften, sharpen or qualify/, /figure together with what it measures/, /last section; nothing follows/, /excerpts, not whole documents/]) {
      expect(STANDPUNKTE_REGEL).toMatch(teil)
    }
    expect(STANDPUNKTE_ERINNERUNG).toMatch(/name who holds each view/)
  })

  it('gilt nicht fuer die Themenuebersicht und steht in der Prompt-Info', () => {
    expect(JSON.stringify(buildTOCMessages('lib', [], { targetLanguage: 'de' }))).not.toContain('How to treat the sources')
    expect(JSON.stringify(rekonstruierePrompt({ question: 'Frage?' }, []))).toContain('How to treat the sources')
  })
})
