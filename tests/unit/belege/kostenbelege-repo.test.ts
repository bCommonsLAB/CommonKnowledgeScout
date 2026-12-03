/** Welle K6: Repository der Kostenbelege gegen eine nachgebaute Sammlung. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BelegDaten } from '@/types/kostenbeleg'

interface Doc extends BelegDaten { _id: string; createdAt: string; updatedAt: string }
interface Filter { _id?: string; von?: { $lte: string }; bis?: { $gte: string } }
const h = vi.hoisted(() => ({ docs: [] as Doc[], name: '', indizes: [] as unknown[], limit: 0 }))

const passt = (d: Doc, f: Filter): boolean =>
  (f._id === undefined || d._id === f._id) && (f.von === undefined || d.von <= f.von.$lte) && (f.bis === undefined || d.bis >= f.bis.$gte)

vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async (name: string) => {
    h.name = name
    return {
      createIndex: async (schluessel: unknown) => { h.indizes.push(schluessel); return 'ok' },
      insertOne: async (doc: Doc) => { h.docs.push({ ...doc }) },
      findOneAndUpdate: async (f: Filter, u: { $set: Partial<Doc> }) => {
        const doc = h.docs.find((d) => passt(d, f))
        if (!doc) return null
        Object.assign(doc, u.$set)
        return { ...doc }
      },
      deleteOne: async (f: Filter) => {
        const vorher = h.docs.length
        h.docs = h.docs.filter((d) => !passt(d, f))
        return { deletedCount: vorher - h.docs.length }
      },
      find: (f: Filter) => ({
        sort: () => ({ limit: (n: number) => { h.limit = n; return { toArray: async () => h.docs.filter((d) => passt(d, f)).slice(0, n) } } }),
      }),
    }
  },
}))

import { aendereBeleg, BELEGE_ZEITRAUM_MAX, erstelleBeleg, KOSTENBELEGE_SAMMLUNG, listeBelege, listeBelegeImZeitraum, loescheBeleg } from '@/lib/repositories/kostenbelege-repo'

const daten = (ueber: Partial<BelegDaten> = {}): BelegDaten => ({
  bezeichnung: 'Datenbank-Anbieter', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', betragEur: 120, waehrung: 'EUR', verteilung: 'nach_platz', stunden: null, stundensatzEur: null, ...ueber,
})
const JETZT = new Date('2026-11-30T10:00:00.000Z')

beforeEach(() => { h.docs = []; h.indizes = [] })

describe('kostenbelege-repo', () => {
  it('legt einen Beleg in der plattformweiten Sammlung an, mit eigener Kennung und Zeitstempeln', async () => {
    const beleg = await erstelleBeleg(daten(), JETZT)
    expect(h.name).toBe(KOSTENBELEGE_SAMMLUNG)
    expect(beleg).toMatchObject({ ...daten(), createdAt: '2026-11-30T10:00:00.000Z', updatedAt: '2026-11-30T10:00:00.000Z' })
    expect(beleg.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(beleg).not.toHaveProperty('_id')
    expect(h.docs[0]._id).toBe(beleg.id)
  })

  it('aendert die fachlichen Felder und laesst createdAt stehen; unbekannte Kennung ist null', async () => {
    const beleg = await erstelleBeleg(daten(), JETZT)
    const neu = await aendereBeleg(beleg.id, daten({ betragEur: 150 }), new Date('2026-12-01T08:00:00.000Z'))
    expect(neu).toMatchObject({ id: beleg.id, betragEur: 150, createdAt: '2026-11-30T10:00:00.000Z', updatedAt: '2026-12-01T08:00:00.000Z' })
    expect(await aendereBeleg('gibt-es-nicht', daten())).toBeNull()
  })

  it('loescht genau einen Beleg und sagt, wenn es ihn nicht gab', async () => {
    const beleg = await erstelleBeleg(daten(), JETZT)
    expect(await loescheBeleg('gibt-es-nicht')).toBe(false)
    expect(await loescheBeleg(beleg.id)).toBe(true)
    expect(h.docs).toHaveLength(0)
  })

  it('findet Belege, deren Zeitraum den gefragten beruehrt — auch ueber Monate und Jahre', async () => {
    await erstelleBeleg(daten({ bezeichnung: 'November' }), JETZT)
    await erstelleBeleg(daten({ bezeichnung: 'Jahr', von: '2026-01-01', bis: '2026-12-31' }), JETZT)
    await erstelleBeleg(daten({ bezeichnung: 'Oktober', von: '2026-10-01', bis: '2026-10-31' }), JETZT)
    await erstelleBeleg(daten({ bezeichnung: 'Jahreswechsel', von: '2026-11-15', bis: '2027-01-14' }), JETZT)
    const namen = async (von: string, bis: string) => (await listeBelegeImZeitraum(von, bis)).map((b) => b.bezeichnung).sort()
    expect(await namen('2026-11-01', '2026-11-30')).toEqual(['Jahr', 'Jahreswechsel', 'November'])
    expect(await namen('2026-10-01', '2026-10-31')).toEqual(['Jahr', 'Oktober'])
    expect(await namen('2027-01-01', '2027-01-31')).toEqual(['Jahreswechsel'])
    expect(await namen('2027-02-01', '2027-02-28')).toEqual([])
    await expect(listeBelegeImZeitraum('2026-12-01', '2026-11-30')).rejects.toThrow(/endet vor seinem Beginn/)
  })

  it('bricht ab, statt mit einem Teil der Belege zu rechnen', async () => {
    h.docs = Array.from({ length: BELEGE_ZEITRAUM_MAX + 1 }, (_, i) => ({ _id: `b${i}`, ...daten(), createdAt: '', updatedAt: '' }))
    await expect(listeBelegeImZeitraum('2026-11-01', '2026-11-30')).rejects.toThrow(/unvollständig/)
    expect(h.limit).toBe(BELEGE_ZEITRAUM_MAX + 1)
  })

  it('die Liste sagt, wenn sie abgeschnitten ist', async () => {
    await erstelleBeleg(daten(), JETZT)
    expect(await listeBelege()).toMatchObject({ abgeschnitten: false, belege: [{ bezeichnung: 'Datenbank-Anbieter' }] })
  })
})
