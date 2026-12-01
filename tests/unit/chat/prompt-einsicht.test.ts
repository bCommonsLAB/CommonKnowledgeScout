/**
 * Prompt-Einsicht (Owner 02.12.2026): was fuer eine Antwort an das
 * Sprachmodell ging, in Teilen. Eigenes Log: immer (aeltere aus dem Text
 * abgeleitet). Antwort aus dem Cache: Kette zum gerechneten Log — von einer
 * FREMDEN Sitzung nur die gespeicherten Teile, nie ihr flacher Text.
 */
import { describe, it, expect, vi } from 'vitest'
import { lesePromptEinsicht, PROMPT_KETTE_MAX, type PromptQuelle } from '@/lib/chat/prompt-einsicht'

const TEILE = [{ art: 'text' as const, rolle: 'system' as const, text: 'Regeln' }, { art: 'quellen' as const, textstellen: 3, dokumente: 2 }]
const FLACH = 'system: Regeln\n\n---\n\nuser: Private fruehere Frage\n\n---\n\nassistant: Antwort\n\n---\n\nuser: Frage'
/** `mitTeilen`: neues Log; ohne: aelteres Log, das nur den flachen Text traegt. */
const prompt = (mitTeilen: boolean) => ({ provider: 'secretary' as const, model: 'm-1', temperature: 0.3, prompt: FLACH, ...(mitTeilen ? { teile: TEILE } : {}) })
const treffer = (queryId: string, vorgaenger: string, rest: Partial<PromptQuelle> = {}): PromptQuelle => ({
  queryId, sessionId: 'ich', retrieval: [{ indexName: '', stage: 'cache_check', level: 'question', cacheFound: true, cachedQueryId: vorgaenger }], ...rest,
})
const ICH = { sessionId: 'ich' }

function lager(logs: PromptQuelle[]) {
  return vi.fn(async (id: string) => logs.find((l) => l.queryId === id) ?? null)
}

describe('lesePromptEinsicht', () => {
  it('eigenes gerechnetes Log: die gespeicherten Teile', async () => {
    const lade = lager([])
    const e = await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich', prompt: prompt(true) }, ICH, lade)
    expect(e).toEqual({ status: 'ok', ausCache: false, teile: TEILE, model: 'm-1', provider: 'secretary', temperature: 0.3 })
    expect(lade).not.toHaveBeenCalled()
  })

  it('eigenes aelteres Log ohne Teile: aus dem Text abgeleitet, der Verlauf nur gezaehlt', async () => {
    const e = await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich', prompt: prompt(false) }, ICH, lager([]))
    expect(e).toMatchObject({ status: 'ok', ausCache: false })
    if (e.status === 'ok') {
      expect(e.teile[1]).toEqual({ art: 'verlauf', nachrichten: 2 })
      expect(JSON.stringify(e.teile)).not.toContain('Private')
    }
  })

  it('Cache-Treffer einer fremden Sitzung: nur die gespeicherten Teile, nie der flache Text', async () => {
    const neu = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', sessionId: 'andere', prompt: prompt(true) }]))
    expect(neu).toMatchObject({ status: 'ok', ausCache: true, teile: TEILE })
    expect(JSON.stringify(neu)).not.toContain('Private')
    // Aelteres fremdes Log: aus fremdem Text wird nichts herausgeschnitten.
    const alt = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', userEmail: 'jemand@example.com', prompt: prompt(false) }]))
    expect(alt).toEqual({ status: 'nicht_einsehbar' })
  })

  it('Cache-Treffer der eigenen frueheren Frage: auch ein aelteres Log ist einsehbar', async () => {
    const sitzung = await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([{ queryId: 'q1', sessionId: 'ich', prompt: prompt(false) }]))
    expect(sitzung).toMatchObject({ status: 'ok', ausCache: true })
    const konto = await lesePromptEinsicht(treffer('q2', 'q1', { sessionId: undefined, userEmail: 'ich@example.com' }), { userEmail: 'ich@example.com' }, lager([{ queryId: 'q1', userEmail: 'ich@example.com', prompt: prompt(false) }]))
    expect(konto).toMatchObject({ status: 'ok', ausCache: true })
    // Angemeldet zaehlt das Konto, nicht eine zufaellig gleiche Sitzungskennung.
    const fremd = await lesePromptEinsicht(treffer('q2', 'q1'), { userEmail: 'ich@example.com', sessionId: 'ich' }, lager([{ queryId: 'q1', sessionId: 'ich', prompt: prompt(false) }]))
    expect(fremd).toEqual({ status: 'nicht_einsehbar' })
  })

  it('folgt der Kette ueber mehrere Cache-Treffer bis zum gerechneten Log', async () => {
    const lade = lager([treffer('q2', 'q1', { sessionId: 'b' }), { queryId: 'q1', sessionId: 'a', prompt: prompt(true) }])
    expect(await lesePromptEinsicht(treffer('q3', 'q2'), ICH, lade)).toMatchObject({ status: 'ok', ausCache: true })
    expect(lade).toHaveBeenCalledTimes(2)
  })

  it('kein Text: Log ohne Prompt und ohne Cache-Schritt, Vorgaenger weg, Kreis oder zu lange Kette', async () => {
    expect(await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich' }, ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht({ queryId: 'q1', sessionId: 'ich', prompt: { ...prompt(true), prompt: '  ' } }, ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([]))).toEqual({ status: 'fehlt' })
    expect(await lesePromptEinsicht(treffer('q2', 'q1'), ICH, lager([treffer('q1', 'q2')]))).toEqual({ status: 'fehlt' })
    const lang = Array.from({ length: PROMPT_KETTE_MAX + 3 }, (_, i) => treffer(`k${i}`, `k${i + 1}`))
    const lade = lager(lang)
    expect(await lesePromptEinsicht(treffer('start', 'k0'), ICH, lade)).toEqual({ status: 'fehlt' })
    expect(lade.mock.calls.length).toBeLessThanOrEqual(PROMPT_KETTE_MAX + 1)
  })
})
