/**
 * Cover der Transformation (E16, Welle F3): bei einer internen Datei entsteht
 * keines — uebersprungen mit Grund, nicht gescheitert.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ twins: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: stub.twins,
}))

import { coverGesperrtProtokolliert, coverNachFreigabe } from '@/lib/external-jobs/cover-freigabe'

const library = { id: 'lib-1', config: {} }
const job = (parameters: Record<string, unknown>) => ({
  jobId: 'j1', libraryId: 'lib-1', parameters, correlation: { jobId: 'j1', libraryId: 'lib-1', source: { itemId: 'q1', name: 'a.pdf' } },
}) as unknown as Parameters<typeof coverNachFreigabe>[0]['job']

beforeEach(() => {
  vi.clearAllMocks()
  stub.twins.mockResolvedValue(new Map())
})

describe('coverNachFreigabe', () => {
  it('oeffentlicher Auftrag: Cover erlaubt', async () => {
    expect(await coverNachFreigabe({ job: job({ freigabe: 'oeffentlich' }), library })).toEqual({ erlaubt: true, freigabe: 'oeffentlich' })
  })

  it('Online-Verhalten unverändert: Auftrag ohne Wert, Twin ohne Feld (Bestand) → Cover erlaubt', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', {
      libraryId: 'lib-1', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'p', userEmail: 'o@x', createdAt: 'x', updatedAt: 'x',
      artifacts: { transcript: { markdown: 'T', frontmatter: { title: 'A' }, createdAt: 'x', updatedAt: 'x' } },
    }]]))
    expect(await coverNachFreigabe({ job: job({}), library })).toEqual({ erlaubt: true, freigabe: 'oeffentlich' })
  })

  it('Online-Verhalten unverändert: Auftrag ohne Wert, ohne Twin, Library ohne Mindest-Freigabe → Cover erlaubt', async () => {
    expect(await coverNachFreigabe({ job: job({}), library })).toEqual({ erlaubt: true, freigabe: 'oeffentlich' })
  })

  it('interner Auftrag: kein Cover', async () => {
    const e = await coverNachFreigabe({ job: job({ freigabe: 'intern' }), library })
    expect(e.erlaubt).toBe(false)
  })

  it('Auftrag ohne Wert: Regel der Quelle (Mindest-Freigabe intern → kein Cover)', async () => {
    const e = await coverNachFreigabe({ job: job({}), library: { id: 'lib-1', config: { mindestFreigabe: 'intern' } } as never })
    expect(e.erlaubt).toBe(false)
    expect(stub.twins).toHaveBeenCalledTimes(1)
  })

  it('unlesbarer Wert: kein Cover, Grund genannt', async () => {
    const e = await coverNachFreigabe({ job: job({ freigabe: 'geheim' }), library })
    expect(e).toMatchObject({ erlaubt: false, grund: expect.stringMatching(/nicht lesbar/) })
  })
})

describe('coverGesperrtProtokolliert', () => {
  it('schreibt Log und Trace bei Sperre', async () => {
    const repo = { traceAddEvent: vi.fn(async () => undefined) }
    const log = vi.fn()
    expect(await coverGesperrtProtokolliert({ job: job({ freigabe: 'intern' }), library, repo, log })).toBe(true)
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ phase: 'cover_image_freigabe_gesperrt' }))
    expect(repo.traceAddEvent).toHaveBeenCalledWith('j1', expect.objectContaining({ name: 'cover_image_freigabe_gesperrt' }))
  })

  it('oeffentlich: nichts protokolliert', async () => {
    const repo = { traceAddEvent: vi.fn(async () => undefined) }
    expect(await coverGesperrtProtokolliert({ job: job({ freigabe: 'oeffentlich' }), library, repo, log: vi.fn() })).toBe(false)
    expect(repo.traceAddEvent).not.toHaveBeenCalled()
  })
})
