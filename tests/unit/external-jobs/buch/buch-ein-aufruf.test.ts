/**
 * Buch-Vorlage mit EINEM Aufruf (Owner 13.12.2026): Die Nachkontrolle hängt
 * an der Kapitelübersicht, nicht an der Zahl der Fenster. Auch hier stehen
 * nur Kapitel mit Zusammenfassung in der Gliederung, und derselbe Prüfaufruf
 * sieht sie durch.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const aufrufe: Array<{ vorlage: string; text: string; kontext: Record<string, unknown> }> = []
let pruefAntwort: unknown = []

vi.mock('@/lib/external-jobs/template-run', () => ({
  runTemplateTransform: vi.fn(async (a: { templateContent: string; extractedText: string; context: Record<string, unknown> }) => {
    aufrufe.push({ vorlage: a.templateContent, text: a.extractedText, kontext: a.context })
    if (pruefAntwort instanceof Error) throw pruefAntwort
    return { meta: { auffaelligkeiten: pruefAntwort } }
  }),
}))

import { kapitelMitInhalt, pruefeKapitelEinAufruf, type EinAufrufArgs } from '@/lib/external-jobs/buch/buch-ein-aufruf'

const KAPITEL = [
  { title: 'Vorwort', level: 1, startPage: 3, endPage: 4, summary: 'Das Vorwort erklärt den Anlass.' },
  { title: 'Teil I', level: 1, startPage: 5, endPage: 20, summary: '' },
  { title: '1. Anfang', level: 2, startPage: 5, endPage: 12, summary: 'Der Anfang beschreibt die Lage.', author: 'Anna Beispiel' },
  { title: '2. Mitte', level: 2, summary: '   ' },
  { title: 'Literatur', level: 1, startPage: 21, endPage: 24, summary: '' },
]

function args(ereignisse: Array<{ name: string; attributes: Record<string, unknown> }>, mitModell = true): EinAufrufArgs {
  return {
    ctx: { jobId: 'j1' } as EinAufrufArgs['ctx'],
    repo: { traceAddEvent: async (_id: string, e: { name: string; attributes: Record<string, unknown> }) => { ereignisse.push(e) } } as unknown as EinAufrufArgs['repo'],
    lang: 'de',
    kontext: { fileName: 'buch.pdf', availableMedia: ['a.jpg'] },
    mitModell,
  }
}

beforeEach(() => {
  aufrufe.length = 0
  pruefAntwort = []
})

describe('kapitelMitInhalt', () => {
  it('behält Kapitel mit Zusammenfassung und den Teil, dessen Unterkapitel eine hat', () => {
    const g = kapitelMitInhalt(KAPITEL)
    expect(g.behalten.map((k) => k.title)).toEqual(['Vorwort', 'Teil I', '1. Anfang'])
    expect(g.weggelassen).toEqual([
      { order: 4, title: '2. Mitte', level: 2, startPage: null, endPage: null, grund: 'ohne_zusammenfassung' },
      { order: 5, title: 'Literatur', level: 1, startPage: 21, endPage: 24, grund: 'ohne_zusammenfassung' },
    ])
    expect(g.befunde).toEqual(['„Teil I": ohne Zusammenfassung; steht in der Gliederung, weil Unterkapitel Inhalt haben.'])
  })

  it('lässt die Liste unverändert, wenn kein Kapitel eine Zusammenfassung hat — mit Befund', () => {
    const ohne = KAPITEL.map((k) => ({ ...k, summary: '' }))
    const g = kapitelMitInhalt(ohne)
    expect(g.behalten).toBe(ohne)
    expect(g.weggelassen).toEqual([])
    expect(g.befunde[0]).toMatch(/Kein Kapitel der Antwort hat eine Zusammenfassung/)
  })
})

describe('pruefeKapitelEinAufruf', () => {
  it('ohne Kapitelübersicht: kein Aufruf, kein Ereignis, meta unberührt', async () => {
    const ereignisse: Array<{ name: string; attributes: Record<string, unknown> }> = []
    const meta = { title: 'T', chapters: [] }
    expect(await pruefeKapitelEinAufruf(args(ereignisse), meta)).toBe(meta)
    expect(await pruefeKapitelEinAufruf(args(ereignisse), { title: 'T' })).toEqual({ title: 'T' })
    expect(aufrufe).toHaveLength(0)
    expect(ereignisse).toEqual([])
  })

  it('filtert die Gliederung und lässt sie durchsehen — auch bei nur einem Aufruf', async () => {
    pruefAntwort = [{ order: 3, hinweis: 'Die Zusammenfassung gibt nur den Titel wieder.' }]
    const ereignisse: Array<{ name: string; attributes: Record<string, unknown> }> = []
    const meta = await pruefeKapitelEinAufruf(args(ereignisse), { title: 'T', chapters: KAPITEL })
    expect((meta.chapters as Array<{ title: string }>).map((k) => k.title)).toEqual(['Vorwort', 'Teil I', '1. Anfang'])
    expect(meta.title).toBe('T')
    expect(aufrufe).toHaveLength(1)
    expect(aufrufe[0].vorlage).toContain('auffaelligkeiten:')
    expect(aufrufe[0].text).toContain('[3] Ebene 2 — 1. Anfang — Anna Beispiel (S. 5–12, 8 Seiten)')
    expect(aufrufe[0].text).toContain('[4] Ebene 2 — 2. Mitte (Seiten unbekannt) — ohne Zusammenfassung geliefert')
    expect(aufrufe[0].kontext).toEqual({ fileName: 'buch.pdf' })
    expect(ereignisse.map((e) => e.name)).toEqual(['buch_ohne_inhalt', 'buch_pruefung', 'buch_befunde'])
    expect(ereignisse[0].attributes).toMatchObject({ anzahl: 2 })
    expect(ereignisse[1].attributes).toMatchObject({
      weg: 'ein_aufruf', geprueft: 5, anzahl: 1, fehler: null,
      auffaelligkeiten: [{ order: 3, title: '1. Anfang', hinweis: 'Die Zusammenfassung gibt nur den Titel wieder.' }],
    })
  })

  it('scheitert die Durchsicht, bleibt das Ergebnis — mit Befund', async () => {
    pruefAntwort = new Error('Secretary nicht erreichbar')
    const ereignisse: Array<{ name: string; attributes: Record<string, unknown> }> = []
    const meta = await pruefeKapitelEinAufruf(args(ereignisse), { chapters: KAPITEL.slice(0, 1) })
    expect(meta.chapters).toHaveLength(1)
    const befunde = ereignisse.find((e) => e.name === 'buch_befunde')?.attributes.befunde
    expect(befunde).toEqual(['Prüfschritt nicht gelaufen: Secretary nicht erreichbar'])
  })

  it('Antwort eines Agenten: Gliederungsregel ja, Modellaufruf nein', async () => {
    const ereignisse: Array<{ name: string; attributes: Record<string, unknown> }> = []
    const meta = await pruefeKapitelEinAufruf(args(ereignisse, false), { chapters: KAPITEL })
    expect(meta.chapters).toHaveLength(3)
    expect(aufrufe).toHaveLength(0)
    expect(ereignisse.map((e) => e.name)).toEqual(['buch_ohne_inhalt', 'buch_befunde'])
  })
})
