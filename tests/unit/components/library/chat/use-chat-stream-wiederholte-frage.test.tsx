// @vitest-environment jsdom

/**
 * Befund 19.12.2026: Eine Frage, die in der Sitzung schon stand (z. B. aus dem
 * Inhaltsverzeichnis noch einmal gewählt), brach im Browser still ab — kein
 * Aufruf, keine Meldung. Die Startseite zeigt nur das jüngste Paar und blieb
 * auf der alten Antwort stehen. Jede Frage muss an den Server gehen; dort
 * beantwortet der Antwort-Cache eine bekannte Frage.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ChatMessage } from '@/components/library/chat/utils/chat-utils'
import type { UseChatStreamParams } from '@/components/library/chat/hooks/use-chat-stream/types'

vi.mock('@/hooks/use-clerk-session-headers', () => ({
  useClerkSessionHeaders: () => ({}),
}))

import { useChatStream } from '@/components/library/chat/hooks/use-chat-stream'

interface GesendeterKoerper {
  message: string
}

const FRAGE = 'Welche Maßnahmen gibt es zur Mobilität?'

function parameter(messages: ChatMessage[]): UseChatStreamParams {
  return {
    libraryId: 'lib',
    cfg: { config: {} },
    messages,
    activeChatId: 'chat-1',
    retriever: 'auto',
    answerLength: 'mittel',
    targetLanguage: 'de',
    character: [],
    accessPerspective: [],
    socialContext: 'standard',
    genderInclusive: false,
    llmModel: 'modell-a',
    galleryFilters: {},
    setMessages: vi.fn(),
    setActiveChatId: vi.fn(),
    setOpenConversations: vi.fn(),
    setChatReferences: vi.fn(),
    onError: vi.fn(),
  } as unknown as UseChatStreamParams
}

afterEach(() => vi.unstubAllGlobals())

describe('useChatStream: schon gestellte Frage', () => {
  it('schickt eine Frage, die schon im Sitzungsverlauf steht, trotzdem an den Server', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 503, statusText: 'Test' }))
    vi.stubGlobal('fetch', fetchMock)

    const verlauf: ChatMessage[] = [
      {
        id: 'q1',
        type: 'question',
        content: FRAGE,
        createdAt: '2026-12-19T10:00:00.000Z',
        answerLength: 'mittel',
        targetLanguage: 'de',
        socialContext: 'standard',
        genderInclusive: false,
        character: [],
        accessPerspective: [],
        facetsSelected: {},
        llmModel: 'modell-a',
      } as unknown as ChatMessage,
      {
        id: 'a1',
        type: 'answer',
        content: 'Alte Antwort',
        createdAt: '2026-12-19T10:00:05.000Z',
      } as unknown as ChatMessage,
    ]
    const p = parameter(verlauf)
    const { result } = renderHook(() => useChatStream(p))

    await act(async () => {
      await result.current.sendQuestion(FRAGE)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const koerper = JSON.parse(String(init.body)) as GesendeterKoerper
    expect(koerper.message).toBe(FRAGE)
    // Die Frage erscheint als neue Nachricht, damit die Startseite sie als jüngstes Paar zeigt.
    expect(p.setMessages).toHaveBeenCalled()
  })
})
