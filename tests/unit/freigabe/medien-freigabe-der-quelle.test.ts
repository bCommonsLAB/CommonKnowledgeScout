/**
 * `medienFreigabeDerQuelle` (E16, Welle F3): eine Regel fuer Waechter und
 * Ingest — Wert der Twins samt verarbeitetem Frontmatter, freigegebene Bilder
 * als Vereinigung, Widerspruch ist ein Fehler.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ twins: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: stub.twins,
}))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { medienFreigabeDerQuelle } from '@/lib/freigabe/freigabe-start'

function twin(frontmatter: Record<string, unknown>) {
  return {
    libraryId: 'lib', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'p', userEmail: 'o@x', createdAt: 'x', updatedAt: 'x',
    artifacts: { transcript: { markdown: 'T', frontmatter, createdAt: 'x', updatedAt: 'x' } },
  }
}
const args = { libraryId: 'lib', libraryConfig: {}, sourceId: 'q1' }

beforeEach(() => stub.twins.mockResolvedValue(new Map()))

describe('medienFreigabeDerQuelle', () => {
  it('ohne Twin und ohne Frontmatter: Mindest-Freigabe, keine Bilder', async () => {
    const r = await medienFreigabeDerQuelle(args)
    expect(r.freigabe).toBe('oeffentlich')
    expect(r.freigegebeneBilder.size).toBe(0)
  })

  it('Twin intern, Frontmatter der Transformation nennt Bilder: Vereinigung', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({ freigabe: 'intern', freigegebene_bilder: '["a.jpeg"]' })]]))
    const r = await medienFreigabeDerQuelle({ ...args, zusaetzlich: { wo: 'Frontmatter', frontmatter: { freigegebene_bilder: ['b.jpeg'] } } })
    expect(r.freigabe).toBe('intern')
    expect([...r.freigegebeneBilder].sort()).toEqual(['a.jpeg', 'b.jpeg'])
  })

  it('Twin und Frontmatter widersprechen sich: Fehler', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({ freigabe: 'intern' })]]))
    await expect(medienFreigabeDerQuelle({ ...args, zusaetzlich: { wo: 'Frontmatter', frontmatter: { freigabe: 'oeffentlich' } } }))
      .rejects.toThrow(FreigabeFehler)
  })

  it('Bestand oeffentlich bleibt oeffentlich, auch wenn die Library inzwischen intern verlangt', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({})]]))
    const r = await medienFreigabeDerQuelle({ ...args, libraryConfig: { mindestFreigabe: 'intern' } })
    expect(r.freigabe).toBe('oeffentlich')
  })
})
