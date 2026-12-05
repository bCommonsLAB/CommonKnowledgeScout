/**
 * Modellwahl fuer frage_stellen, golden_set_fahren und den Laeufer (05.12.2026):
 * Aufruf vor Library (`chat.models.chat`) vor Standard-Modell der App; ein
 * abgeschaltetes Library-Modell ist ein Fehler, kein stiller Ersatz.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const getAllLlmModels = vi.fn()
const findeModell = vi.fn()
vi.mock('@/lib/db/llm-models-repo', () => ({ getAllLlmModels: () => getAllLlmModels() }))
vi.mock('@/lib/db/llm-models-admin-repo', () => ({ findeModell: (id: string) => findeModell(id) }))

import { waehleFrageModell } from '@/lib/chat/golden-set/frage-modell'

const AKTIVE = [{ modelId: 'anbieter/erstes' }, { modelId: 'anbieter/zweites' }]

describe('waehleFrageModell', () => {
  beforeEach(() => {
    getAllLlmModels.mockReset().mockResolvedValue(AKTIVE)
    findeModell.mockReset().mockResolvedValue(null)
  })

  it('nimmt das Chat-Modell der Library, wenn es aktiv ist', async () => {
    findeModell.mockResolvedValue({ modelId: 'anbieter/zweites', isActive: true })
    await expect(waehleFrageModell({ library: ' anbieter/zweites ' })).resolves.toEqual({ model: 'anbieter/zweites', modellHerkunft: 'library' })
    expect(findeModell).toHaveBeenCalledWith('anbieter/zweites')
  })

  it('ohne Modell an der Library gilt das Standard-Modell der App — mit Herkunft', async () => {
    await expect(waehleFrageModell({})).resolves.toEqual({ model: 'anbieter/erstes', modellHerkunft: 'standard' })
    await expect(waehleFrageModell({ library: '  ' })).resolves.toEqual({ model: 'anbieter/erstes', modellHerkunft: 'standard' })
    expect(findeModell).not.toHaveBeenCalled()
  })

  it('abgeschaltetes Library-Modell wirft mit den waehlbaren Modellen — kein Ersatz', async () => {
    findeModell.mockResolvedValue({ modelId: 'anbieter/alt', isActive: false })
    await expect(waehleFrageModell({ library: 'anbieter/alt' })).rejects.toThrow(
      /"anbieter\/alt" ist in der KS-Liste abgeschaltet — waehlbar: anbieter\/erstes, anbieter\/zweites/,
    )
  })

  it('abgeschaltet und nichts aktiv: der Fehler sagt es', async () => {
    findeModell.mockResolvedValue({ modelId: 'anbieter/alt', isActive: false })
    getAllLlmModels.mockResolvedValue([])
    await expect(waehleFrageModell({ library: 'anbieter/alt' })).rejects.toThrow(/keine aktiven Modelle/)
  })

  it('ein Modell ausserhalb der Liste wird wie verlangt gerechnet', async () => {
    await expect(waehleFrageModell({ library: 'fremd/modell' })).resolves.toEqual({ model: 'fremd/modell', modellHerkunft: 'library' })
  })

  it('ein im Aufruf genanntes Modell geht vor und wird nicht geprueft', async () => {
    await expect(waehleFrageModell({ aufruf: 'eigenes/modell', library: 'anbieter/zweites' })).resolves.toEqual({ model: 'eigenes/modell', modellHerkunft: 'aufruf' })
    expect(findeModell).not.toHaveBeenCalled()
  })

  it('weder Library-Modell noch aktives Modell der App: Fehler', async () => {
    getAllLlmModels.mockResolvedValue([])
    await expect(waehleFrageModell({})).rejects.toThrow(/Kein Modell/)
  })
})
