/**
 * Prompt-Info als Rekonstruktion (Owner 01.12.2026): wie die Frage an das
 * Sprachmodell formuliert ist — kurz, fuer Menschen ohne Vorwissen. Anweisung,
 * Frage, Hinweis auf die Quellen, Vorgabe zur Laenge, Hinweis auf Technik.
 * Zitierweise, Ausgabeformat und Beispiel stehen NICHT da.
 */
import { describe, it, expect } from 'vitest'
import { rekonstruierePrompt } from '@/lib/chat/prompt-rekonstruktion'
import { buildChatMessages, styleInstruction } from '@/lib/chat/common/prompt'

const BASIS = { question: 'Was gilt?', answerLength: 'mittel' as const, targetLanguage: 'de' as const, genderInclusive: false }
const arten = (teile: ReturnType<typeof rekonstruierePrompt>) => teile.map((t) => t.art)
const texte = (teile: ReturnType<typeof rekonstruierePrompt>) => teile.flatMap((t) => (t.art === 'text' ? [t.text] : []))

describe('rekonstruierePrompt', () => {
  it('ohne Antwortregeln: Anweisung, Frage, Quellen-Hinweis, Laengenvorgabe, Technik-Hinweis', () => {
    const teile = rekonstruierePrompt(BASIS, [])
    expect(arten(teile)).toEqual(['text', 'text', 'quellen', 'text', 'technik'])
    const [anweisung, frage, vorgabe] = texte(teile)
    // Die Anweisung ist die System-Message des echten Prompt-Baus.
    expect(anweisung).toBe(buildChatMessages('Was gilt?', [], 'mittel', { targetLanguage: 'de', genderInclusive: false, facetDefs: [] })[0].content.trim())
    expect(frage).toBe('Question:\nWas gilt?')
    expect(vorgabe).toBe(`Requirements:\n${styleInstruction('mittel')}`)
  })

  it('mit Antwortregeln: der Regeltext steht in der Anweisung, die Laengenvorgabe entfaellt (die Regeln ersetzen sie)', () => {
    const teile = rekonstruierePrompt({ ...BASIS, antwortregeln: 'Ein Absatz je Dokument, hoechstens 20.' }, [])
    expect(arten(teile)).toEqual(['text', 'text', 'quellen', 'technik'])
    expect(texte(teile)[0]).toContain('Ein Absatz je Dokument, hoechstens 20.')
  })

  it('die Technik der Anwendung steht nicht da: kein Ausgabeformat, keine Zitierweise, kein Beispiel', () => {
    const alles = JSON.stringify(rekonstruierePrompt(BASIS, []))
    for (const wort of ['Output Format', 'JSON', 'usedReferences', 'suggestedQuestions', 'Available descriptions', 'Example']) {
      expect(alles).not.toContain(wort)
    }
  })

  it('Sprache und Sprachstil der Antwort wirken auf die Anweisung, die Laenge auf die Vorgabe', () => {
    const de = texte(rekonstruierePrompt(BASIS, []))
    const en = texte(rekonstruierePrompt({ ...BASIS, targetLanguage: 'en' }, []))
    expect(en[0]).not.toBe(de[0])
    const kurz = texte(rekonstruierePrompt({ ...BASIS, answerLength: 'kurz' }, []))
    expect(kurz[2]).not.toBe(de[2])
    expect(kurz[0]).toBe(de[0])
  })

  it('ohne Laenge gilt die Vorgabe der Anwendung', () => {
    expect(rekonstruierePrompt({ question: 'Was gilt?' }, [])).toEqual(rekonstruierePrompt({ question: 'Was gilt?', answerLength: 'ausführlich' }, []))
  })
})
