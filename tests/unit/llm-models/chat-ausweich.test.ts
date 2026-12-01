// @vitest-environment node
/**
 * Ausweich-Modell fuer Fragen (Owner 01.12.2026): Ein abgeschaltetes Modell wird vor der Frage
 * ersetzt; ein ausgefallenes wird nur abgeschaltet, wenn seine Probe scheitert UND die Gegenprobe
 * der Vorgabe klappt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Eintrag { modelId: string; isActive: boolean }

const liste: Eintrag[] = []
const aendereModell = vi.fn(async (modelId: string, felder: { isActive?: boolean }) => {
  const e = liste.find((m) => m.modelId === modelId)
  if (e && felder.isActive !== undefined) e.isActive = felder.isActive
})
const speichereProbe = vi.fn(async () => undefined)
const probiereModell = vi.fn()

vi.mock('@/lib/chat/common/llm', () => ({
  LlmProviderError: class LlmProviderError extends Error {
    constructor(message: string, public code?: string, public statusCode?: number) { super(message) }
  },
}))
vi.mock('@/lib/db/llm-models-repo', () => ({ getAllLlmModels: async () => liste.filter((m) => m.isActive) }))
vi.mock('@/lib/db/llm-models-admin-repo', () => ({
  findeModell: async (id: string) => liste.find((m) => m.modelId === id) ?? null,
  aendereModell: (...a: [string, { isActive?: boolean }]) => aendereModell(...a),
  speichereProbe: (...a: unknown[]) => speichereProbe(...(a as [])),
}))
vi.mock('@/lib/llm-models/modell-probe', () => ({ probiereModell: (id: string) => probiereModell(id) }))

import { LlmProviderError } from '@/lib/chat/common/llm'
import { AUSFALL_URHEBER, ersatzNachAusfall, waehleChatModell } from '@/lib/llm-models/chat-ausweich'

const ablehnung = () => new LlmProviderError('Secretary Service Fehler (400): model is no longer available', 'SecretaryRequestError', 400)
const probe = (ok: boolean) => ({ ok, at: '2026-12-01T00:00:00.000Z', ms: 5, ...(ok ? { antwort: 'OK' } : { fehler: 'weg' }) })

beforeEach(() => {
  liste.length = 0
  liste.push({ modelId: 'vorgabe/a', isActive: true }, { modelId: 'tot/b', isActive: true }, { modelId: 'aus/c', isActive: false })
  aendereModell.mockClear(); speichereProbe.mockClear(); probiereModell.mockReset()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('waehleChatModell (vor der Frage)', () => {
  it('laesst aktive Modelle und Modelle ausserhalb der Liste unberuehrt', async () => {
    expect(await waehleChatModell('tot/b')).toEqual({ modell: 'tot/b' })
    expect(await waehleChatModell('fremd/x')).toEqual({ modell: 'fremd/x' })
  })

  it('ersetzt ein abgeschaltetes Modell durch die Vorgabe und nennt das gewuenschte', async () => {
    expect(await waehleChatModell('aus/c')).toEqual({ modell: 'vorgabe/a', ersetztFuer: 'aus/c' })
    expect(console.warn).toHaveBeenCalled()
  })

  it('wirft, wenn kein anderes Modell aktiv ist', async () => {
    liste.forEach((m) => { m.isActive = false })
    await expect(waehleChatModell('aus/c')).rejects.toThrow(/kein anderes Modell ist aktiv/)
  })
})

describe('ersatzNachAusfall (nach gescheitertem Aufruf)', () => {
  it('Probe scheitert, Gegenprobe klappt: Modell abgeschaltet, Vorgabe als Ersatz', async () => {
    probiereModell.mockImplementation(async (id: string) => probe(id !== 'tot/b'))
    expect(await ersatzNachAusfall('tot/b', ablehnung())).toBe('vorgabe/a')
    expect(aendereModell).toHaveBeenCalledWith('tot/b', { isActive: false }, AUSFALL_URHEBER)
    expect(speichereProbe).toHaveBeenCalledWith('tot/b', expect.objectContaining({ ok: false }), AUSFALL_URHEBER)
    // Danach greift der Ersatz schon vor der Frage.
    expect(await waehleChatModell('tot/b')).toEqual({ modell: 'vorgabe/a', ersetztFuer: 'tot/b' })
  })

  // Live-Befund 01.12.2026: Themenuebersicht und Frage laufen gleichzeitig mit demselben Modell.
  it('gleichzeitige Frage: das Modell ist inzwischen abgeschaltet — Ersatz ohne neue Probe', async () => {
    expect(await ersatzNachAusfall('aus/c', ablehnung())).toBe('vorgabe/a')
    expect(probiereModell).not.toHaveBeenCalled()
    expect(aendereModell).not.toHaveBeenCalled()
  })

  it('faellt die Vorgabe selbst aus, uebernimmt das naechste aktive Modell', async () => {
    probiereModell.mockImplementation(async (id: string) => probe(id !== 'vorgabe/a'))
    expect(await ersatzNachAusfall('vorgabe/a', ablehnung())).toBe('tot/b')
  })

  it('das Modell antwortet auf die Probe: anderer Fehler, nichts abgeschaltet', async () => {
    probiereModell.mockResolvedValue(probe(true))
    expect(await ersatzNachAusfall('tot/b', ablehnung())).toBeNull()
    expect(aendereModell).not.toHaveBeenCalled()
  })

  it('auch die Gegenprobe scheitert (Dienst oder Schluessel): nichts abgeschaltet', async () => {
    probiereModell.mockResolvedValue(probe(false))
    expect(await ersatzNachAusfall('tot/b', ablehnung())).toBeNull()
    expect(aendereModell).not.toHaveBeenCalled()
  })

  it('keine Ablehnung (5xx, Zeitueberschreitung, fremder Fehler): keine Probe, kein Ersatz', async () => {
    expect(await ersatzNachAusfall('tot/b', new LlmProviderError('kaputt', 'SecretaryRequestError', 502))).toBeNull()
    expect(await ersatzNachAusfall('tot/b', new LlmProviderError('Zeit', 'SecretaryRequestError'))).toBeNull()
    expect(await ersatzNachAusfall('tot/b', new Error('irgendwas'))).toBeNull()
    expect(probiereModell).not.toHaveBeenCalled()
  })

  it('Modell ausserhalb der Liste oder einziges aktives Modell: kein Ersatz', async () => {
    expect(await ersatzNachAusfall('fremd/x', ablehnung())).toBeNull()
    liste.find((m) => m.modelId === 'vorgabe/a')!.isActive = false
    expect(await ersatzNachAusfall('tot/b', ablehnung())).toBeNull()
    expect(probiereModell).not.toHaveBeenCalled()
  })
})
