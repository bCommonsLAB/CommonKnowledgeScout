/** Welle K5: Hochrechnung speichern — ein neuer Lauf ersetzt den vorigen, nie Gemessenes. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

interface Doc { jobId: string; schritt: string; herkunft: string; nachtragLauf?: string; aufrufe: unknown[] }
const h = vi.hoisted(() => ({ docs: [] as Doc[], schritte: [] as string[], loeschenScheitert: false, einfuegenScheitert: false, teilweise: false, indizes: 0 }))

/** Filter der Funktionen unter Test: herkunft und `nachtragLauf` (gleich oder `$lt`). */
function passt(doc: Doc, filter: { herkunft?: string; nachtragLauf?: string | { $lt: string } }): boolean {
  if (filter.herkunft !== undefined && doc.herkunft !== filter.herkunft) return false
  if (filter.nachtragLauf === undefined) return true
  if (typeof filter.nachtragLauf === 'string') return doc.nachtragLauf === filter.nachtragLauf
  return doc.nachtragLauf !== undefined && doc.nachtragLauf < filter.nachtragLauf.$lt
}
vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async () => ({
    createIndex: async () => { h.indizes += 1; return 'ok' },
    find: (filter: Parameters<typeof passt>[1]) => ({ limit: () => ({ toArray: async () => h.docs.filter((d) => passt(d, filter)) }), toArray: async () => h.docs.filter((d) => passt(d, filter)) }),
    insertMany: async (neu: Doc[]) => {
      h.schritte.push('insertMany')
      if (h.einfuegenScheitert) throw new Error('Schreiben abgelehnt')
      if (h.teilweise) { h.docs.push(neu[0]); throw new Error('nach dem ersten abgebrochen') }
      h.docs.push(...neu)
    },
    distinct: async (feld: string, filter: Parameters<typeof passt>[1]) => [...new Set(h.docs.filter((d) => passt(d, filter)).flatMap((d) => (feld === 'nachtragLauf' ? [d.nachtragLauf] : d.aufrufe.map((a) => (a as { prozessId?: string }).prozessId))))],
    deleteMany: async (filter: Parameters<typeof passt>[1]) => {
      h.schritte.push('deleteMany')
      if (h.loeschenScheitert) throw new Error('Verbindung weg')
      const vorher = h.docs.length
      h.docs = h.docs.filter((d) => !passt(d, filter))
      return { deletedCount: vorher - h.docs.length }
    },
  }),
}))

import { ersetzeHochrechnung, hochrechnungJobId, leseGemessenenVerbrauch, leseGespeicherteProzessIds, leseHochrechnungen } from '@/lib/repositories/erschliessung-hochrechnung-repo'

const posten = (lauf: string, ueber: Partial<VerbrauchHochrechnung> = {}): VerbrauchHochrechnung => ({
  lauf, datum: '2026-11-30T12:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 100, dokumente: 2, preisJeEinheitUsd: 0.001, kostenUsd: 0.1,
  ohneModell: false, stichprobe: { zeilen: 5, jobs: 5, menge: 286, libraries: 3 }, ...ueber,
})
const GEMESSEN: Doc = { jobId: 'job-1', schritt: 'extraktion', herkunft: 'gemessen', aufrufe: [{ prozessId: 'p1' }] }
const ALT: Doc = { jobId: 'nachtrag:alt:pdf:seiten', schritt: 'extraktion', herkunft: 'hochgerechnet', nachtragLauf: 'alt', aufrufe: [] }

describe('ersetzeHochrechnung', () => {
  beforeEach(() => {
    h.docs = [{ ...GEMESSEN }, { ...ALT }]
    h.schritte = []
    h.loeschenScheitert = false
    h.einfuegenScheitert = false
    h.teilweise = false
    h.indizes = 0
  })

  it('schreibt erst die neuen Posten und entfernt dann die des Vorgaengers; Gemessenes bleibt', async () => {
    const e = await ersetzeHochrechnung('lib-1', 'neu', [
      { schritt: 'extraktion', hochrechnung: posten('neu') },
      { schritt: 'extraktion', hochrechnung: posten('neu', { einheit: 'dokumente' }) },
    ])
    expect(h.schritte).toEqual(['insertMany', 'deleteMany'])
    expect(e).toEqual({ geschrieben: 2, ersetzt: 1, ersetzteLaeufe: ['alt'] })
    expect(h.docs.map((d) => [d.herkunft, d.jobId])).toEqual([
      ['gemessen', 'job-1'], ['hochgerechnet', 'nachtrag:neu:pdf:seiten'], ['hochgerechnet', 'nachtrag:neu:pdf:dokumente'],
    ])
    expect(h.docs[0]).toEqual(GEMESSEN)
    expect(h.docs[1]).toMatchObject({ herkunft: 'hochgerechnet', nachtragLauf: 'neu', aufrufe: [], sourceItemId: null, zeit: '2026-11-30T12:00:00.000Z', hochrechnung: { lauf: 'neu', kostenUsd: 0.1 } })
  })

  it('ein Lauf ohne Posten entfernt den Vorgaenger ebenfalls', async () => {
    expect(await ersetzeHochrechnung('lib-1', 'neu', [])).toEqual({ geschrieben: 0, ersetzt: 1, ersetzteLaeufe: ['alt'] })
    expect(h.docs).toEqual([GEMESSEN])
  })

  it('laesst die alte Schaetzung stehen, wenn das Schreiben scheitert', async () => {
    h.einfuegenScheitert = true
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('neu') }])).rejects.toThrow('Schreiben abgelehnt')
    // Aufgeraeumt wird nur der eigene Lauf; die alte Schaetzung und das Gemessene bleiben.
    expect(h.schritte).toEqual(['insertMany', 'deleteMany'])
    expect(h.docs).toEqual([GEMESSEN, ALT])
  })

  it('sagt es laut, wenn nach dem Schreiben das Entfernen scheitert', async () => {
    h.loeschenScheitert = true
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('neu') }])).rejects.toThrow(/liessen sich nicht entfernen.*Verbindung weg/)
    expect(h.docs).toHaveLength(3)
  })

  it('weist Posten eines anderen Laufs ab und bildet eindeutige Kennungen', async () => {
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('anderer') }])).rejects.toThrow(/gehoert zu Lauf/)
    expect(hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'dokumente' })).toBe('nachtrag:l1:alle:dokumente')
    // 2.102.0: Posten desselben Schritts und derselben Einheit unterscheiden sich durch Modell und Rueckfall.
    const kennungen = [
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'zeichen', modell: 'modell-a', preisJeModell: true, rueckfall: null }),
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'zeichen', modell: 'modell-a', preisJeModell: false, rueckfall: null }),
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'zeichen', modell: null, preisJeModell: false, rueckfall: null }),
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'artefakte', modell: null, preisJeModell: false, rueckfall: 'umfang_unbekannt' }),
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'artefakte', modell: null, preisJeModell: false, rueckfall: 'stichprobe_zu_klein' }),
      hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'dokumente', rueckfall: 'umfang_unbekannt' }),
    ]
    expect(kennungen).toEqual([
      'nachtrag:l1:alle:zeichen:modell=modell-a', 'nachtrag:l1:alle:zeichen:modell=modell-a/preis-alle', 'nachtrag:l1:alle:zeichen:modell-unbekannt',
      'nachtrag:l1:alle:artefakte:modell-unbekannt:umfang_unbekannt', 'nachtrag:l1:alle:artefakte:modell-unbekannt:stichprobe_zu_klein', 'nachtrag:l1:alle:dokumente:umfang_unbekannt',
    ])
    // Modellnamen mit „:" und „/" (Anbieter/Modell:Variante) sind kodiert — zwei verschiedene Posten geben nie dieselbe Kennung.
    const heikel: Array<Parameters<typeof hochrechnungJobId>[0]> = [
      { lauf: 'l1', art: null, einheit: 'zeichen', modell: 'a', preisJeModell: false, rueckfall: null },
      { lauf: 'l1', art: null, einheit: 'zeichen', modell: 'a/preis-alle', preisJeModell: true, rueckfall: null },
      { lauf: 'l1', art: null, einheit: 'artefakte', modell: 'a', preisJeModell: true, rueckfall: 'umfang_unbekannt' },
      { lauf: 'l1', art: null, einheit: 'artefakte', modell: 'a:umfang_unbekannt', preisJeModell: true, rueckfall: null },
      { lauf: 'l1', art: null, einheit: 'artefakte', modell: 'modell-unbekannt', preisJeModell: true, rueckfall: null },
      { lauf: 'l1', art: null, einheit: 'artefakte', modell: null, preisJeModell: false, rueckfall: null },
      { lauf: 'l1', art: null, einheit: 'zeichen', modell: 'anbieter/modell:frei', preisJeModell: true, rueckfall: null },
    ]
    expect(new Set(heikel.map(hochrechnungJobId)).size).toBe(heikel.length)
    expect(hochrechnungJobId(heikel[6])).toBe('nachtrag:l1:alle:zeichen:modell=anbieter%2Fmodell%3Afrei')
  })

  it('entfernt nach einem Schreiben, das mittendrin scheitert, den eigenen Teil-Lauf wieder', async () => {
    h.teilweise = true
    await expect(ersetzeHochrechnung('lib-1', 'neu', [
      { schritt: 'extraktion', hochrechnung: posten('neu') },
      { schritt: 'extraktion', hochrechnung: posten('neu', { einheit: 'dokumente' }) },
    ])).rejects.toThrow(/Schreiben gescheitert \(nach dem ersten abgebrochen\).*Teil-Lauf ist wieder entfernt.*Vorgaengers gilt weiter/)
    expect(h.docs).toEqual([GEMESSEN, ALT])
  })

  it('zwei Laeufe zugleich loeschen sich nicht gegenseitig: entfernt wird nur, was VOR dem eigenen Lauf sortiert', async () => {
    const A = '20261130T120000-aaaa'
    const B = '20261130T120001-bbbb'
    h.docs = [{ ...GEMESSEN }, { ...ALT, nachtragLauf: '20261101T000000-alt0', jobId: 'nachtrag:20261101T000000-alt0:pdf:seiten' }]
    // B (juenger) schreibt und raeumt zuerst auf, dann A (aelter): A darf B nicht loeschen.
    await ersetzeHochrechnung('lib-1', B, [{ schritt: 'extraktion', hochrechnung: posten(B) }])
    const a = await ersetzeHochrechnung('lib-1', A, [{ schritt: 'extraktion', hochrechnung: posten(A) }])
    expect(a).toEqual({ geschrieben: 1, ersetzt: 0, ersetzteLaeufe: [] })
    expect(h.docs.filter((d) => d.herkunft === 'hochgerechnet').map((d) => d.nachtragLauf).sort()).toEqual([A, B])
    // Der naechste Lauf raeumt beide ab.
    const C = '20261130T130000-cccc'
    expect(await ersetzeHochrechnung('lib-1', C, [])).toMatchObject({ ersetzt: 2, ersetzteLaeufe: [A, B] })
    expect(h.docs).toEqual([GEMESSEN])
  })
})

describe('Lesewege legen nichts an', () => {
  beforeEach(() => {
    h.docs = [{ ...GEMESSEN }, { ...ALT }]
    h.indizes = 0
  })

  it('lesen ohne createIndex — eine Vorschau erzeugt in keiner Library eine Sammlung', async () => {
    // Eigene Kennungen: der Index-Merker des Repos gilt je Library und waere sonst schon gesetzt.
    expect([...(await leseGespeicherteProzessIds('lib-lesen-1'))]).toEqual(['p1'])
    expect((await leseGemessenenVerbrauch('lib-lesen-2')).eintraege).toHaveLength(1)
    expect(await leseHochrechnungen('lib-lesen-3')).toHaveLength(1)
    expect(h.indizes).toBe(0)
    // Gegenprobe: der Schreibweg legt die Indizes an.
    await ersetzeHochrechnung('lib-lesen-4', 'neu', [])
    expect(h.indizes).toBeGreaterThan(0)
  })
})
