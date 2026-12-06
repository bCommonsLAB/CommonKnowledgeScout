/**
 * Contract-Test `llm_models` (Welle P1): dieselben Faelle ueber die Fassaden
 * `llm-models-repo` und `llm-models-admin-repo`, gegen MongoDB (Attrappe) und
 * PostgreSQL (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { getAllLlmModels, getDefaultLlmModel, getLlmModelById, getSupportedLanguagesForModel } from '@/lib/db/llm-models-repo'
import {
  aendereModell, findeModell, legeModellAn, listeAlleModelle, loescheModell, setzeReihenfolge, speichereProbe,
  type LlmModelAdmin,
} from '@/lib/db/llm-models-admin-repo'
import { vertragsTreiber } from './vertrag-treiber'

function modell(modelId: string, order: number, ueber: Partial<LlmModelAdmin> = {}): LlmModelAdmin {
  return {
    _id: modelId, name: `Name ${modelId}`, provider: modelId.split('/')[0], modelId, supportedLanguages: ['de', 'en'],
    strengths: 'schnell', isActive: true, order, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    ...ueber,
  }
}

const PROBE = { ok: true, at: '2026-12-06T08:00:00.000Z', ms: 420, antwort: 'Hallo' }

describe.each(vertragsTreiber(['llm_models']))('llm_models: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => {
    await treiber.leeren()
    await legeModellAn(modell('google/b', 2, { url: 'https://openrouter.ai/models/google/b' }))
    await legeModellAn(modell('openai/a', 1))
    await legeModellAn(modell('anthropic/c', 2))
    await legeModellAn(modell('mistral/aus', 0, { isActive: false }))
  })

  it('listet aktive Modelle nach order, dann modelId, ohne Verwaltungsfelder', async () => {
    await speichereProbe('openai/a', PROBE, 'owner@example.org')
    const liste = await getAllLlmModels()
    expect(liste.map((m) => m.modelId)).toEqual(['openai/a', 'anthropic/c', 'google/b'])
    expect(liste[0]).not.toHaveProperty('probe')
    expect(liste[0]).not.toHaveProperty('updatedBy')
    expect(liste[2]).toEqual(modell('google/b', 2, { url: 'https://openrouter.ai/models/google/b' }))
    expect((await getDefaultLlmModel())?.modelId).toBe('openai/a')
  })

  it('findet aktive Modelle nach Kennung, abgeschaltete nicht', async () => {
    expect((await getLlmModelById('google/b'))?.name).toBe('Name google/b')
    expect(await getLlmModelById('mistral/aus')).toBeNull()
    expect(await getLlmModelById('gibt/es-nicht')).toBeNull()
    expect(await getSupportedLanguagesForModel('openai/a')).toEqual(['de', 'en'])
    expect(await getSupportedLanguagesForModel('mistral/aus')).toEqual([])
  })

  it('Verwaltung sieht alle Eintraege samt Probe und letzter Aenderung', async () => {
    await speichereProbe('mistral/aus', PROBE, 'owner@example.org')
    expect((await listeAlleModelle()).map((m) => m.modelId)).toEqual(['mistral/aus', 'openai/a', 'anthropic/c', 'google/b'])
    expect(await findeModell('mistral/aus')).toMatchObject({ isActive: false, probe: PROBE, updatedBy: 'owner@example.org' })
    expect(await findeModell('gibt/es-nicht')).toBeNull()
  })

  it('legt nicht doppelt an', async () => {
    await expect(legeModellAn(modell('openai/a', 9))).rejects.toThrow('"openai/a" steht schon in der Liste')
    expect((await findeModell('openai/a'))?.order).toBe(1)
  })

  it('aendert Name, Staerken und Schalter mit Zeit und Person', async () => {
    await aendereModell('google/b', { name: 'Neu', isActive: false }, 'owner@example.org')
    const b = await findeModell('google/b')
    expect(b).toMatchObject({ name: 'Neu', isActive: false, strengths: 'schnell', updatedBy: 'owner@example.org' })
    expect((b?.updatedAt ?? '') > '2026-12-01T10:00:00.000Z').toBe(true)
    await expect(aendereModell('gibt/es-nicht', { name: 'x' }, 'o')).rejects.toThrow('steht nicht in der Liste')
    await expect(speichereProbe('gibt/es-nicht', PROBE, 'o')).rejects.toThrow('steht nicht in der Liste')
  })

  it('schreibt die Reihenfolge und meldet fehlende Eintraege', async () => {
    await setzeReihenfolge(new Map([['google/b', 0], ['openai/a', 5]]), 'owner@example.org')
    expect((await getAllLlmModels()).map((m) => m.modelId)).toEqual(['google/b', 'anthropic/c', 'openai/a'])
    await setzeReihenfolge(new Map(), 'owner@example.org')
    await expect(setzeReihenfolge(new Map([['google/b', 1], ['gibt/es-nicht', 2]]), 'o')).rejects.toThrow('Reihenfolge nur teilweise gespeichert (1/2)')
  })

  it('loescht und meldet fehlende Eintraege', async () => {
    await loescheModell('anthropic/c')
    expect(await findeModell('anthropic/c')).toBeNull()
    await expect(loescheModell('anthropic/c')).rejects.toThrow('steht nicht in der Liste')
  })
})
