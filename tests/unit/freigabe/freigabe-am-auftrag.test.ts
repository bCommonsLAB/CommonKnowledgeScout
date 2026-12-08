/**
 * Freigabe am Auftrag sicherstellen (E16, Welle F2): Auftraege ohne Wert
 * (Bruecke, Wizard, Secretary-Routen, Stapel) bekommen beim Start den Wert
 * nach derselben Regel; er wird am Auftrag gespeichert und im Trace vermerkt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ getLibraryById: vi.fn(), twins: vi.fn() }))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ getLibraryById: stub.getLibraryById }) } }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: stub.twins,
}))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { freigabeAmAuftragSicherstellen } from '@/lib/freigabe/freigabe-am-auftrag'

const repo = { mergeParameters: vi.fn(async () => undefined), traceAddEvent: vi.fn(async () => undefined) }
const basis = { repo, jobId: 'j1', libraryId: 'lib-1', sourceId: 'q1' }

function twinMit(freigabe: string) {
  return {
    libraryId: 'lib-1', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'root', userEmail: 'o@x', createdAt: 'x', updatedAt: 'x',
    artifacts: { transcript: { markdown: 'T', frontmatter: { freigabe }, createdAt: 'x', updatedAt: 'x' } },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  stub.getLibraryById.mockResolvedValue({ id: 'lib-1', config: {} })
  stub.twins.mockResolvedValue(new Map())
})

describe('freigabeAmAuftragSicherstellen', () => {
  it('Wert am Auftrag: bleibt, nichts gespeichert', async () => {
    expect(await freigabeAmAuftragSicherstellen({ ...basis, parameters: { freigabe: 'intern' } })).toEqual({ freigabe: 'intern', entschieden: false })
    expect(repo.mergeParameters).not.toHaveBeenCalled()
    expect(stub.getLibraryById).not.toHaveBeenCalled()
  })

  it('ohne Wert, ohne Twin: Mindest-Freigabe der Library, gespeichert und im Trace', async () => {
    expect(await freigabeAmAuftragSicherstellen({ ...basis, parameters: {} })).toEqual({ freigabe: 'oeffentlich', entschieden: true })
    expect(repo.mergeParameters).toHaveBeenCalledWith('j1', { freigabe: 'oeffentlich' })
    expect(repo.traceAddEvent).toHaveBeenCalledWith('j1', expect.objectContaining({ name: 'freigabe_entschieden', attributes: { freigabe: 'oeffentlich' } }))
  })

  it('ohne Wert, Twin ist intern: neues Transkript uebernimmt „intern“', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twinMit('intern')]]))
    expect(await freigabeAmAuftragSicherstellen({ ...basis, parameters: undefined })).toEqual({ freigabe: 'intern', entschieden: true })
    expect(repo.mergeParameters).toHaveBeenCalledWith('j1', { freigabe: 'intern' })
  })

  it('unbekannte Library oder unlesbarer Wert: FreigabeFehler, nichts gespeichert', async () => {
    stub.getLibraryById.mockResolvedValue(null)
    await expect(freigabeAmAuftragSicherstellen({ ...basis, parameters: {} })).rejects.toThrow(FreigabeFehler)
    stub.getLibraryById.mockResolvedValue({ id: 'lib-1', config: {} })
    stub.twins.mockResolvedValue(new Map([['q1', twinMit('geheim')]]))
    await expect(freigabeAmAuftragSicherstellen({ ...basis, parameters: {} })).rejects.toThrow(FreigabeFehler)
    expect(repo.mergeParameters).not.toHaveBeenCalled()
  })
})
