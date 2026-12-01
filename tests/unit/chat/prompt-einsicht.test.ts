/**
 * Prompt-Einsicht (Owner 02.12.2026): der an das Sprachmodell gesendete Text
 * zu einer Antwort. Eigenes Log: immer. Antwort aus dem Cache: Kette zum
 * gerechneten Log — der Text einer FREMDEN Sitzung nur, wenn belegt ist, dass
 * kein Gespraechsverlauf mitging.
 */
import { describe, it, expect, vi } from 'vitest'
import { lesePromptEinsicht, PROMPT_KETTE_MAX, type PromptQuelle } from '@/lib/chat/prompt-einsicht'

const prompt = (verlaufNachrichten?: number) => ({ provider: 'secretary' as const, model: 'm-1', temperature: 0.3, prompt: 'system: Regeln\n\n---\n\nuser: Frage', ...(verlaufNachrichten !== undefined ? { verlaufNachrichten } : {}) })
const treffer = (queryId: string, vorgaenger: string, rest: Partial<PromptQuelle> = {}): PromptQuelle => ({
  queryId, sessionId: 'ich', retrieval: [{ indexName: '', stage: 'cache_check', level: 'question', cacheFound: true, cachedQueryId: vorgaenger }], ...rest,
})
const ICH = { sessionId: 'ich' }

function lager(logs: PromptQuelle[]) {
  return vi.fn(async (id: string) => logs.find((l) => l.queryId === id) ?? null)
}

describe('lesePromptEinsicht', () => {
  it('eigenes gerechnetes Log: der Text, auch mit Verlauf und ohne das neue Feld', async () => {
    const lade = lager([])
    const e = await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich', prompt: prompt() }, ICH, lade)
    expect(e).toEqual({ status: 'ok', ausCache: false, text: 'system: Regeln\n\n---\n\nuser: Frage', model: 'm-1', provider: 'secretary', temperature: 0.3 })
    expect(lade).not.toHaveBeenCalled()
  })

  it('Cache-Treffer einer fremden Sitzung: Text nur, wenn belegt kein Verlauf mitging', async () => {
    const ohneVerlauf = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', sessionId: 'andere', prompt: prompt(0) }]))
    expect(ohneVerlauf).toMatchObject({ status: 'ok', ausCache: true, model: 'm-1' })
    const mitVerlauf = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', sessionId: 'andere', prompt: prompt(4) }]))
    expect(mitVerlauf).toEqual({ status: 'nicht_einsehbar' })
  })

  it('aelteres fremdes Log ohne das Feld: nicht einsehbar — es wird nichts geraten', async () => {
    const e = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', userEmail: 'jemand@example.com', prompt: prompt() }]))
    expect(e).toEqual({ status: 'nicht_einsehbar' })
  })

  it('Cache-Treffer der eigenen frueheren Frage: der Text, auch mit Verlauf', async () => {
    const sitzung = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', sessionId: 'ich', prompt: prompt(2) }]))
    expect(sitzung).toMatchObject({ status: 'ok', ausCache: true })
    const konto = await lesePromptEinsicht(treffer('q2', 'q1', { sessionId: undefined, userEmail: 'ich@example.com' }), { userEmail: 'ich@example.com' }, lager([{ queryId: 'q1', userEmail: 'ich@example.com', prompt: prompt() }]))
    expect(konto).toMatchObject({ status: 'ok', ausCache: true })
    // Angemeldet zaehlt das Konto, nicht eine zufaellig gleiche Sitzungskennung.
    const fremd = await lesePromptEinsicht(treffer('q2', 'q1'), { userEmail: 'ich@example.com', sessionId: 'ich' }, lager([{ queryId: 'q1', sessionId: 'ich', prompt: prompt() }]))
    expect(fremd).toEqual({ status: 'nicht_einsehbar' })
  })

  it('folgt der Kette ueber mehrere Cache-Treffer bis zum gerechneten Log', async () => {
    const lade = lager([treffer('q2', 'q1', { sessionId: 'b' }), { queryId: 'q1', sessionId: 'a', prompt: prompt(0) }])
    expect(await lesePromptEinsicht(treffer('q3', 'q2'), ICH, lade)).toMatchObject({ status: 'ok', ausCache: true })
    expect(lade).toHaveBeenCalledTimes(2)
  })

  it('kein Text: Log ohne Prompt und ohne Cache-Schritt, Vorgaenger weg, Kreis oder zu lange Kette', async () => {
    expect(await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich' }, ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich', prompt: { ...prompt(), prompt: '  ' } }, ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([treffer('q1', 'q2')]))).toEqual({ status: 'fehlt' })
    const lang = Array.from({ length: PROMPT_KETTE_MAX + 3 }, (_, i) => treffer(`k${i}`, `k${i + 1}`))
    const lade = lager(lang)
    expect(await lesePromptEinsicht(treffer('start', 'k0'), ICH, lade)).toEqual({ status: 'fehlt' })
    expect(lade.mock.calls.length).toBeLessThanOrEqual(PROMPT_KETTE_MAX + 1)
  })
})
