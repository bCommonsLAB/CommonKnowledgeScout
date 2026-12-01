/**
 * Prompt in lesbaren Teilen (Owner 02.12.2026): Anweisungen und Frage im
 * Wortlaut, Quellen und frueheres Gespraech nur benannt — nie ausgeschrieben.
 */
import { describe, it, expect } from 'vitest'
import { bauePromptTeile, promptTeileAusText } from '@/lib/chat/prompt-teile'

const KONTEXT = 'Source [1] a.md (passage 1/2):\nGeheimer Wortlaut A\n\nSource [1] a.md (passage 2/2):\nWortlaut B\n\nSource [2] b.md:\nWortlaut C'
const FRAGE = `Question:\nWas gilt?\n\nSources:\n${KONTEXT}\n\nRequirements:\n- Kurz.`
const ZAHLEN = { textstellen: 3, dokumente: 2 }

describe('bauePromptTeile', () => {
  it('System und Frage im Wortlaut, die Quellen an ihrer Stelle nur benannt', () => {
    const teile = bauePromptTeile([{ role: 'system', content: 'Du bist genau.' }, { role: 'user', content: FRAGE }], KONTEXT, ZAHLEN)
    expect(teile).toEqual([
      { art: 'text', rolle: 'system', text: 'Du bist genau.' },
      { art: 'text', rolle: 'user', text: 'Question:\nWas gilt?\n\nSources:' },
      { art: 'quellen', textstellen: 3, dokumente: 2 },
      { art: 'text', rolle: 'user', text: 'Requirements:\n- Kurz.' },
    ])
    expect(JSON.stringify(teile)).not.toContain('Wortlaut')
  })

  it('das fruehere Gespraech wird nur gezaehlt, nie ausgeschrieben', () => {
    const teile = bauePromptTeile([
      { role: 'system', content: 'S' },
      { role: 'user', content: 'Fruehere private Frage' }, { role: 'assistant', content: 'Fruehere Antwort' },
      { role: 'user', content: FRAGE },
    ], KONTEXT, ZAHLEN)
    expect(teile?.[1]).toEqual({ art: 'verlauf', nachrichten: 2 })
    expect(JSON.stringify(teile)).not.toContain('private')
  })

  it('Quellen-Block nicht oder mehrfach im Prompt: keine Teile (null) statt eines geratenen Schnitts', () => {
    expect(bauePromptTeile([{ role: 'user', content: 'ohne Block' }], KONTEXT, ZAHLEN)).toBeNull()
    expect(bauePromptTeile([{ role: 'user', content: `${KONTEXT}\n\n${KONTEXT}` }], KONTEXT, ZAHLEN)).toBeNull()
    expect(bauePromptTeile([], KONTEXT, ZAHLEN)).toBeNull()
  })

  it('ohne Quellen (leerer Block) bleibt die Frage ein Teil', () => {
    expect(bauePromptTeile([{ role: 'user', content: 'Frage' }], '', { textstellen: 0, dokumente: 0 })).toEqual([{ art: 'text', rolle: 'user', text: 'Frage' }])
  })
})

describe('promptTeileAusText (aelteres eigenes Log)', () => {
  const flach = (mitVerlauf: boolean) => ['system: Du bist genau.', ...(mitVerlauf ? ['user: Alte Frage', 'assistant: Alte Antwort'] : []), `user: ${FRAGE}`].join('\n\n---\n\n')

  it('erkennt System, Verlauf und Quellen-Block und zaehlt Textstellen und Dokumente', () => {
    expect(promptTeileAusText(flach(true))).toEqual([
      { art: 'text', rolle: 'system', text: 'Du bist genau.' },
      { art: 'verlauf', nachrichten: 2 },
      { art: 'text', rolle: 'user', text: 'Question:\nWas gilt?\n\nSources:' },
      { art: 'quellen', textstellen: 3, dokumente: 2 },
      { art: 'text', rolle: 'user', text: 'Requirements:\n- Kurz.' },
    ])
    expect(promptTeileAusText(flach(false)).some((t) => t.art === 'verlauf')).toBe(false)
  })

  it('unbekannter Aufbau: der Text bleibt ein Teil im Wortlaut', () => {
    expect(promptTeileAusText('irgendein Text')).toEqual([{ art: 'text', rolle: 'user', text: 'irgendein Text' }])
    expect(promptTeileAusText('system: S\n\n---\n\nuser: Frage ohne Block')).toEqual([{ art: 'text', rolle: 'system', text: 'S' }, { art: 'text', rolle: 'user', text: 'Frage ohne Block' }])
  })
})

// Gegen den echten Prompt-Bau: Der Orchestrator erkennt den Quellen-Block am woertlichen `buildContext`.
import { buildChatMessages, buildContext, buildTOCMessages } from '@/lib/chat/common/prompt'

describe('bauePromptTeile am echten Prompt', () => {
  const sources = [
    { id: 'c1', fileId: 'f1', fileName: 'a.md', text: 'Erste Stelle im Wortlaut', score: 0.9, metadata: {} },
    { id: 'c2', fileId: 'f2', fileName: 'b.md', text: 'Zweite Stelle im Wortlaut', score: 0.8, metadata: {} },
  ] as unknown as Parameters<typeof buildContext>[0]
  const kontext = buildContext(sources, undefined, [])
  const zahlen = { textstellen: 2, dokumente: 2 }

  it('Frage mit Verlauf und Antwortregeln: Regeln bleiben lesbar, Quellen und Verlauf sind nur benannt', () => {
    const messages = buildChatMessages('Was gilt?', sources, 'mittel', {
      antwortregeln: 'Ein Absatz je Dokument.', facetDefs: [], targetLanguage: 'de',
      chatHistory: [{ question: 'Fruehere private Frage', answer: 'Fruehere Antwort' }],
    } as Parameters<typeof buildChatMessages>[3])
    const teile = bauePromptTeile(messages, kontext, zahlen)
    expect(teile).not.toBeNull()
    const arten = (teile ?? []).map((t) => t.art)
    expect(arten.filter((a) => a === 'quellen')).toHaveLength(1)
    expect(arten.filter((a) => a === 'verlauf')).toHaveLength(1)
    const json = JSON.stringify(teile)
    expect(json).toContain('Ein Absatz je Dokument.')
    expect(json).toContain('Was gilt?')
    expect(json).not.toContain('im Wortlaut')
    expect(json).not.toContain('private')
  })

  it('Themenuebersicht: derselbe Block wird erkannt', () => {
    const messages = buildTOCMessages('lib', sources, { facetDefs: [], targetLanguage: 'de' } as Parameters<typeof buildTOCMessages>[2])
    const teile = bauePromptTeile(messages, kontext, zahlen)
    expect(teile).not.toBeNull()
    expect(JSON.stringify(teile)).not.toContain('im Wortlaut')
  })
})
