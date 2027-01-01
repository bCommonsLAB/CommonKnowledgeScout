/**
 * @fileoverview „Zuletzt verwendet“: geschrieben beim Oeffnen einer Library,
 * nicht bei jedem Aufruf; ein Fehler bricht nichts ab und wird nachgeholt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const schreiben = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/repositories/mcp-keys-repo', () => ({ updateMcpAccountKeyNutzung: schreiben }))

import { NUTZUNG_ABSTAND_MS, vermerkeSchluesselNutzung } from '@/lib/mcp/schluessel-nutzung'

const WER = 'person@example.org'
const T0 = Date.parse('2027-01-01T10:00:00Z')

beforeEach(() => {
  schreiben.mockClear()
})

describe('vermerkeSchluesselNutzung', () => {
  it('viele Aufrufe an derselben Library schreiben einmal, nach einer Stunde wieder', async () => {
    for (let i = 0; i < 5; i += 1) await vermerkeSchluesselNutzung(WER, 'k1', 'lib-a', T0 + i)
    expect(schreiben).toHaveBeenCalledTimes(1)
    expect(schreiben).toHaveBeenCalledWith(WER, 'k1', '2027-01-01T10:00:00.000Z')
    await vermerkeSchluesselNutzung(WER, 'k1', 'lib-a', T0 + NUTZUNG_ABSTAND_MS)
    expect(schreiben).toHaveBeenCalledTimes(2)
  })

  it('eine andere Library oder ein anderer Schluessel zaehlt als neues Oeffnen', async () => {
    await vermerkeSchluesselNutzung(WER, 'k2', 'lib-a', T0)
    await vermerkeSchluesselNutzung(WER, 'k2', 'lib-b', T0)
    await vermerkeSchluesselNutzung(WER, 'k3', 'lib-a', T0)
    expect(schreiben).toHaveBeenCalledTimes(3)
  })

  it('scheitert das Schreiben: kein Wurf, Fehler im Log, naechster Aufruf versucht es erneut', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    schreiben.mockRejectedValueOnce(new Error('Datenbank weg'))
    await expect(vermerkeSchluesselNutzung(WER, 'k4', 'lib-a', T0)).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledTimes(1)
    await vermerkeSchluesselNutzung(WER, 'k4', 'lib-a', T0 + 1)
    expect(schreiben).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })
})
