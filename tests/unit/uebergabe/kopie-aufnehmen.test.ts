/**
 * @fileoverview BR7, P3: `nimmKopieAuf` — genau die neue Kopie in Galerie und
 * Suche aufnehmen; jeder Grund, es nicht zu tun, steht im Ergebnis.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TransferErgebnis } from '@/lib/shadow-twin/transfer-family'

const h = vi.hoisted(() => ({ recht: vi.fn(), enqueue: vi.fn(), twins: new Map<string, unknown>() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/uebergabe/uebergabe-rechte', () => ({ pruefeAufnahmeRecht: h.recht }))
vi.mock('@/lib/external-jobs/enqueue-ingest-job', () => ({ enqueueIngestOnlyJob: h.enqueue }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: async () => h.twins }))

import { nimmKopieAuf } from '@/lib/uebergabe/kopie-aufnehmen'

const ERGEBNIS = {
  plan: { quelle: { name: 'Interview.m4a' } }, vorschau: false, schritte: [{ schritt: 'quelle_kopiert', status: 'ok' }], neueSourceId: 'kopie-1', offen: [],
} as unknown as TransferErgebnis
const aufnehmen = (ergebnis: TransferErgebnis = ERGEBNIS, sprache = 'de') =>
  nimmKopieAuf({ userEmail: 'tn@example.org', nachLibraryId: 'wir', zielOrdnerId: 'ordner-b', ergebnis, sprache })

beforeEach(() => {
  vi.clearAllMocks()
  h.twins.clear()
  h.twins.set('kopie-1', { artifacts: { transformation: { 'interview-de': { de: { markdown: 'Text', updatedAt: '2026-12-20' } } } } })
  h.recht.mockResolvedValue(undefined)
  h.enqueue.mockResolvedValue({ jobId: 'job-1' })
})

describe('nimmKopieAuf', () => {
  it('startet den Ingest fuer genau die neue Quelle, Recht an die Uebergabe gebunden', async () => {
    expect(await aufnehmen()).toEqual({ status: 'gestartet', jobId: 'job-1', vorlage: 'interview-de', sprache: 'de' })
    expect(h.recht).toHaveBeenCalledWith({ userEmail: 'tn@example.org', nachLibraryId: 'wir', sourceId: 'kopie-1', uebergebeneSourceIds: ['kopie-1'] })
    expect(h.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      libraryId: 'wir', template: 'interview-de', targetLanguage: 'de', source: { itemId: 'kopie-1', parentId: 'ordner-b', name: 'Interview.m4a' },
    }))
  })

  it('ohne Recht: kein Job, Grund im Ergebnis (die Kopie bleibt)', async () => {
    h.recht.mockRejectedValue(new Error('braucht die Stufe „mitgestalten“'))
    expect(await aufnehmen()).toEqual({ status: 'fehler', grund: 'braucht die Stufe „mitgestalten“' })
    expect(h.enqueue).not.toHaveBeenCalled()
  })

  it('keine Transformation in der Sprache: uebersprungen mit Grund', async () => {
    expect(await aufnehmen(ERGEBNIS, 'it')).toEqual({ status: 'uebersprungen', grund: 'keine Transformation in Sprache „it“ — zuerst transformieren' })
  })

  it('Vorschau oder gescheiterter Schritt: nichts aufgenommen, kein Rechte-Aufruf', async () => {
    expect((await aufnehmen({ ...ERGEBNIS, vorschau: true, neueSourceId: null })).status).toBe('uebersprungen')
    const halb = { ...ERGEBNIS, schritte: [{ schritt: 'export_ziel', status: 'fehler' as const }] }
    expect(await aufnehmen(halb)).toEqual({ status: 'uebersprungen', grund: 'Übergabe unvollständig (Schritt export_ziel) — erst den Stand prüfen' })
    expect(h.recht).not.toHaveBeenCalled()
  })
})
