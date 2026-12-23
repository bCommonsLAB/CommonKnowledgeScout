// @vitest-environment jsdom

/** Modell fuer Fragen: eigene Wahl → Chat-Modell der Library → erstes der Liste (Owner 23.12.2026). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { waehleFragenModell } from '@ks/contracts'

const h = vi.hoisted(() => ({ library: undefined as unknown, modelle: undefined as unknown }))
vi.mock('@ks/shell/react', () => ({ useActiveLibrary: () => h.library }))
vi.mock('@ks/api-client', () => ({ useLlmModels: () => ({ data: h.modelle, error: null }) }))

import { useStoryModell } from '@/hooks/use-story-modell'

const LISTE = [{ _id: 'x1', modelId: 'schnell' }, { _id: 'x2', modelId: 'gross' }]
const mit = (chat?: string) => ({ config: { chat: { models: { chat } } } })

beforeEach(() => {
  h.library = mit('gross')
  h.modelle = LISTE
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('useStoryModell', () => {
  it('ohne eigene Wahl gilt das Modell der Library, ohne dieses das erste der Liste', () => {
    const setzen = vi.fn()
    expect(renderHook(() => useStoryModell('', setzen)).result.current.modell).toBe('gross')
    h.library = mit(undefined)
    expect(renderHook(() => useStoryModell('', setzen)).result.current.modell).toBe('schnell')
    // Die Vorgabe wird nicht zur Wahl gemacht
    expect(setzen).not.toHaveBeenCalled()
  })
  it('eine eigene Wahl gewinnt', () => {
    expect(renderHook(() => useStoryModell('schnell', vi.fn())).result.current.modell).toBe('schnell')
  })
  it('fragt nicht mit dem falschen Modell, solange die Liste laedt', () => {
    h.modelle = undefined
    expect(renderHook(() => useStoryModell('', vi.fn())).result.current.modell).toBe('')
  })
  it('Speichern mit der Vorgabe ist keine Wahl', () => {
    const { result } = renderHook(() => useStoryModell('', vi.fn()))
    expect(result.current.alsEigeneWahl('gross')).toBe('')
    expect(result.current.alsEigeneWahl('schnell')).toBe('schnell')
  })
  it('eine verschwundene Wahl faellt auf die Vorgabe, eine alte _id wird uebersetzt', () => {
    const setzen = vi.fn()
    renderHook(() => useStoryModell('weg', setzen))
    expect(setzen).toHaveBeenLastCalledWith('')
    renderHook(() => useStoryModell('x1', setzen))
    expect(setzen).toHaveBeenLastCalledWith('schnell')
  })
  it('abgeschaltetes Library-Modell: erstes der Liste, laut gemeldet', () => {
    h.library = mit('abgeschaltet')
    expect(renderHook(() => useStoryModell('', vi.fn())).result.current.modell).toBe('schnell')
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('nicht aktiv'))
  })
})

describe('waehleFragenModell (auch im Embed)', () => {
  it('leere Liste ergibt leer', () => expect(waehleFragenModell([], 'gross')).toBe(''))
})
