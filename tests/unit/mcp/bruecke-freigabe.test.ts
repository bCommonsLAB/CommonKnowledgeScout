/**
 * Optionaler Parameter `freigabe` an der Bruecke (E16, Welle F2):
 * `quelle_erschliessen` und `transformation_starten` entscheiden je Quelle mit
 * derselben Regel wie der Dialog.
 */
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ twins: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: stub.twins,
}))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { FREIGABE_INPUT, freigabeFuerBrueckenquelle } from '@/lib/mcp/bruecke-freigabe'
import type { Library } from '@/types/library'

const library = { id: 'lib-1', config: {} } as unknown as Library

function twinMit(freigabe: string) {
  return {
    libraryId: 'lib-1', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'root', userEmail: 'o@x', createdAt: 'x', updatedAt: 'x',
    artifacts: { transcript: { markdown: 'T', frontmatter: { freigabe }, createdAt: 'x', updatedAt: 'x' } },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  stub.twins.mockResolvedValue(new Map())
})

describe('FREIGABE_INPUT', () => {
  it('optional, nur bekannte Werte', () => {
    expect(FREIGABE_INPUT.parse(undefined)).toBeUndefined()
    expect(FREIGABE_INPUT.parse('intern')).toBe('intern')
    expect(FREIGABE_INPUT.safeParse('geheim').success).toBe(false)
  })
})

describe('freigabeFuerBrueckenquelle', () => {
  it('ohne Wunsch, ohne Twin: Mindest-Freigabe der Library', async () => {
    expect(await freigabeFuerBrueckenquelle(library, 'q1', undefined)).toBe('oeffentlich')
  })

  it('ohne Wunsch, Twin intern: neues Transkript uebernimmt den Wert', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twinMit('intern')]]))
    expect(await freigabeFuerBrueckenquelle(library, 'q1', undefined)).toBe('intern')
  })

  it('Wunsch „intern“ fuer eine neue Datei: bis F3 abgewiesen', async () => {
    await expect(freigabeFuerBrueckenquelle(library, 'q1', 'intern')).rejects.toThrow(FreigabeFehler)
  })

  it('Wunsch weicht vom bestehenden Twin ab: abgewiesen (Wechsel ist F4)', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twinMit('intern')]]))
    await expect(freigabeFuerBrueckenquelle(library, 'q1', 'oeffentlich')).rejects.toThrow(FreigabeFehler)
  })
})

describe('Werkzeuge nehmen den Parameter', () => {
  it.each(['src/lib/mcp/tools-erschliessen.ts', 'src/lib/mcp/tools-transformation.ts'])('%s', (datei) => {
    expect(readFileSync(datei, 'utf-8')).toMatch(/freigabe: FREIGABE_INPUT/)
  })
})
