/**
 * Prompt-Info als Rekonstruktion (Owner 02.12.2026): der Aufbau der Anfrage
 * an das Sprachmodell, nachgebaut aus den Einstellungen der Antwort — mit dem
 * echten Prompt-Bau. Anweisung, Frage, Vorgaben und Regeln im Wortlaut; was
 * am Lauf haengt (Gespraech, Quellen, Dokument-Beschreibungen) nur benannt.
 */
import { describe, it, expect } from 'vitest'
import { rekonstruierePrompt } from '@/lib/chat/prompt-rekonstruktion'

const BASIS = { question: 'Was gilt?', answerLength: 'mittel' as const, targetLanguage: 'de' as const, genderInclusive: false }

describe('rekonstruierePrompt', () => {
  it('Aufbau in fester Reihenfolge: Anweisung, Gespraech, Frage, Quellen, Vorgaben, Beschreibungen, Rest', () => {
    const teile = rekonstruierePrompt(BASIS, [])
    expect(teile.map((t) => (t.art === 'text' ? `text:${t.rolle}` : t.art))).toEqual(['text:system', 'verlauf', 'text:user', 'quellen', 'text:user', 'beschreibungen', 'text:user'])
    const texte = teile.filter((t) => t.art === 'text').map((t) => (t.art === 'text' ? t.text : ''))
    expect(texte[1]).toBe('Question:\nWas gilt?\n\nSources:')
    expect(texte[2].startsWith('Requirements:\n- ')).toBe(true)
    expect(texte[2].endsWith('- Available descriptions:')).toBe(true)
    expect(texte[3]).toContain('Output Format:')
  })

  it('der Regeltext der Antwort steht im Wortlaut, die Laenge wirkt auf die Vorgaben', () => {
    const mit = JSON.stringify(rekonstruierePrompt({ ...BASIS, antwortregeln: 'Ein Absatz je Dokument, hoechstens 20.' }, []))
    expect(mit).toContain('Ein Absatz je Dokument, hoechstens 20.')
    expect(JSON.stringify(rekonstruierePrompt(BASIS, []))).not.toContain('Ein Absatz je Dokument')
    const kurz = JSON.stringify(rekonstruierePrompt({ ...BASIS, answerLength: 'kurz' }, []))
    expect(kurz).not.toBe(JSON.stringify(rekonstruierePrompt(BASIS, [])))
  })

  it('gesetzte Filter stehen nach den Beschreibungen im Rest', () => {
    const teile = rekonstruierePrompt({ ...BASIS, facetsSelected: { year: ['2026'] } }, [{ metaKey: 'year', label: 'Jahr', type: 'string' }] as Parameters<typeof rekonstruierePrompt>[1])
    const rest = teile[teile.length - 1]
    expect(rest.art === 'text' && rest.text).toContain('filter criteria')
  })

  it('Frage oder Regeltext mit denselben Worten wie die Marken verschieben den Schnitt nicht', () => {
    const teile = rekonstruierePrompt({ question: 'Was heisst\nSources:\nhier?', answerLength: 'mittel', antwortregeln: 'Requirements:\n- Available descriptions: keine' }, [])
    expect(teile.map((t) => t.art)).toEqual(['text', 'verlauf', 'text', 'quellen', 'text', 'beschreibungen', 'text'])
    const frage = teile[2]
    expect(frage.art === 'text' && frage.text).toBe('Question:\nWas heisst\nSources:\nhier?\n\nSources:')
  })

  it('ohne Laenge gilt die Vorgabe der Anwendung', () => {
    expect(rekonstruierePrompt({ question: 'Was gilt?' }, [])).toEqual(rekonstruierePrompt({ question: 'Was gilt?', answerLength: 'ausführlich' }, []))
  })
})
