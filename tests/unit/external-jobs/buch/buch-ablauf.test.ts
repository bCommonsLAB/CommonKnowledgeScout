/**
 * Buch-Ablauf Ende zu Ende mit nachgebildetem Transformer (Owner 12.12.2026):
 * Gerüst-Aufruf, Fenster statt Einzelkapitel, Nachfrage bei Luecken, Teile
 * aus Unterkapiteln, Eingabe fuer das Ganze ohne Rohtext. Seit 13.12.2026:
 * Der Fenster-Aufruf entscheidet am Wortlaut, ob ein Eintrag Inhalt hat;
 * die Gliederung zeigt nur Eintraege mit Zusammenfassung; ein Pruefaufruf
 * sieht sie am Ende durch.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from './buch-fixture'

const aufrufe: Array<{ vorlage: string; text: string }> = []
let ausgelassen: string | null = null
/** Schluessel, die der nachgebildete Fenster-Aufruf als reine Liste meldet (k10: Sachregister). */
let listen = new Set(['k10'])
/** Antwort des Pruefaufrufs; ein Fehler-Objekt laesst ihn scheitern. */
let pruefAntwort: unknown = []

vi.mock('@/lib/external-jobs/template-run', () => ({
  runTemplateTransform: vi.fn(async (a: { templateContent: string; extractedText: string }) => {
    aufrufe.push({ vorlage: a.templateContent, text: a.extractedText })
    if (a.templateContent.includes('eintraege:')) return { meta: { eintraege: VERZEICHNIS_ANTWORT } }
    if (a.templateContent.includes('auffaelligkeiten:')) {
      if (pruefAntwort instanceof Error) throw pruefAntwort
      return { meta: { auffaelligkeiten: pruefAntwort } }
    }
    const schluessel = [...a.extractedText.matchAll(/=== \[([\w-]+)\]/g)].map((m) => m[1])
    const kapitel = schluessel
      .filter((s) => s !== ausgelassen || (ausgelassen = null, false))
      .map((s) => listen.has(s)
        ? { schluessel: s, inhalt: false, summary: '', keywords: [] }
        : { schluessel: s, inhalt: true, summary: `Satz eins zu ${s}. Satz zwei. Satz drei. Satz vier.`, keywords: ['commons', s] })
    return { meta: { kapitel } }
  }),
}))

import { fuehreBuchAblaufAus } from '@/lib/external-jobs/buch/buch-ablauf'
import type { BuchRahmen } from '@/lib/external-jobs/buch/buch-aufrufe'

function rahmen(meldungen: string[] = [], attribute: Record<string, Record<string, unknown>> = {}): BuchRahmen {
  return {
    ctx: { jobId: 'j1' } as BuchRahmen['ctx'],
    lang: 'de',
    kontext: {},
    melde: async (name, a) => { meldungen.push(name); attribute[name] = a },
  }
}

const istFenster = (a: { vorlage: string }) => a.vorlage.includes('Ausschnitt eines Werks')
const istTeile = (a: { vorlage: string }) => a.vorlage.includes('mehrere Teile eines Werks')

beforeEach(() => {
  aufrufe.length = 0
  ausgelassen = null
  listen = new Set(['k10'])
  pruefAntwort = []
})

describe('fuehreBuchAblaufAus', () => {
  it('passt das kleine Buch in ein Fenster: Gerüst + 1 Fenster + 1 Teile-Aufruf + Prüfung', async () => {
    const meldungen: string[] = []
    const attribute: Record<string, Record<string, unknown>> = {}
    const e = await fuehreBuchAblaufAus(rahmen(meldungen, attribute), BUCH_TRANSKRIPT, 200_000)
    expect(aufrufe).toHaveLength(4)
    expect(e.aufrufe).toBe(4)
    expect(e.pages).toBe(13)
    expect(meldungen).toContain('buch_geruest')
    // Auch das Register geht an den Fenster-Aufruf: Der entscheidet am Wortlaut.
    expect(aufrufe.find(istFenster)?.text).toContain('=== [k10] Sachregister')
    // In der Gliederung steht nur, was eine Zusammenfassung hat; das Verzeichnis bleibt vollständig.
    expect(e.chapters).toHaveLength(9)
    expect(e.chapters.every((c) => typeof c.summary === 'string' && c.summary.length > 0)).toBe(true)
    expect(e.chapters.some((c) => c.title === 'Sachregister')).toBe(false)
    expect(e.toc).toHaveLength(10)
    expect(e.toc[9]).toEqual({ title: 'Sachregister', page: 12, level: 1 })
    expect(e.weggelassen).toEqual([{ order: 10, title: 'Sachregister', level: 1, startPage: 13, endPage: 13, grund: 'ohne_inhalt' }])
    expect(attribute.buch_ohne_inhalt).toEqual({ anzahl: 1, eintraege: [{ title: 'Sachregister', vonSeite: 13, bisSeite: 13, grund: 'ohne_inhalt' }] })
    expect(e.eingabeGanzes).not.toContain('Sachregister (S. 13')
    expect(e.befunde).toEqual([])
    expect(e.chapters.find((c) => c.title === 'KAPITEL II – GESTALTEN')?.summary).toMatch(/t6/)
    expect(e.toc[0]).toEqual({ title: 'Vorwort', page: 3, level: 1 })
    // Überblick: Einträge der obersten Ebene, jeder mit Zusammenfassung.
    expect(meldungen).toContain('buch_ueberblick')
    const ueberblick = e.chapters.filter((c) => c.overview === true)
    expect(ueberblick.map((c) => c.order)).toEqual([1, 2, 3, 6])
    expect(e.chapters.every((c) => typeof c.overview === 'boolean')).toBe(true)
    expect(attribute.buch_pruefung).toEqual({ geprueft: 10, anzahl: 0, auffaelligkeiten: [], fehler: null })
  })

  it('ein Eintrag mit Text bekommt seine Zusammenfassung, auch wenn der Titel nach Beiwerk klingt', async () => {
    listen = new Set()
    const e = await fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 200_000)
    expect(e.chapters).toHaveLength(10)
    expect(e.chapters[9]).toMatchObject({ title: 'Sachregister', summary: expect.stringMatching(/k10/) })
    expect(e.weggelassen).toEqual([])
  })

  it('ein Teil aus lauter Listen bekommt keine Zusammenfassung und steht nicht in der Gliederung', async () => {
    listen = new Set(['k8', 'k9', 'k10'])
    const e = await fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 200_000)
    // Der Teile-Aufruf nennt nur KAPITEL I; KAPITEL II und „Langlebige Commons" haben nichts zusammenzufassen.
    const teile = aufrufe.filter(istTeile)
    expect(teile).toHaveLength(1)
    expect(teile[0].text).toContain('=== [t3]')
    expect(teile[0].text).not.toMatch(/=== \[t6\]|=== \[t7\]/)
    expect(e.chapters.map((c) => c.order)).toEqual([1, 2, 3, 4, 5])
    expect(e.weggelassen.map((w) => [w.order, w.grund])).toEqual([[6, 'ohne_inhalt'], [7, 'ohne_inhalt'], [8, 'ohne_inhalt'], [9, 'ohne_inhalt'], [10, 'ohne_inhalt']])
  })

  it('der Prüfschritt meldet Auffälligkeiten im Ereignis und ändert nichts', async () => {
    pruefAntwort = [
      { order: 5, hinweis: 'Die Zusammenfassung handelt   vom vorigen Kapitel.' },
      { order: 99, hinweis: 'Unbekannte Nummer.' },
      { order: 10, hinweis: 'Weggelassen, obwohl der Titel Fließtext erwarten lässt.' },
    ]
    const attribute: Record<string, Record<string, unknown>> = {}
    const e = await fuehreBuchAblaufAus(rahmen([], attribute), BUCH_TRANSKRIPT, 200_000)
    const pruefung = aufrufe[aufrufe.length - 1]
    expect(pruefung.text).toContain('# Gliederung')
    expect(pruefung.text).toContain('[1] Ebene 1 — Vorwort — Berta Vorne (S. 5–5, 1 Seiten)')
    expect(pruefung.text).toMatch(/# Weggelassen\n\n\[10\] Ebene 1 — Sachregister \(S. 13–13\) — kein Fließtext/)
    expect(attribute.buch_pruefung).toMatchObject({
      geprueft: 10, anzahl: 2, fehler: null,
      auffaelligkeiten: [
        { order: 5, title: '»Doras Gesetz« – Prinzipien für gemeinsame Institutionen', hinweis: 'Die Zusammenfassung handelt vom vorigen Kapitel.' },
        { order: 10, title: 'Sachregister', hinweis: 'Weggelassen, obwohl der Titel Fließtext erwarten lässt.' },
      ],
    })
    expect(e.befunde).toEqual(['Prüfschritt: 1 Meldung(en) ohne Text oder zu einer unbekannten Nummer verworfen.'])
    expect(e.chapters).toHaveLength(9)
  })

  it('scheitert der Prüfschritt, läuft der Ablauf weiter — mit Befund, nicht still', async () => {
    pruefAntwort = new Error('Secretary nicht erreichbar')
    const attribute: Record<string, Record<string, unknown>> = {}
    const e = await fuehreBuchAblaufAus(rahmen([], attribute), BUCH_TRANSKRIPT, 200_000)
    expect(e.chapters).toHaveLength(9)
    expect(e.befunde).toEqual(['Prüfschritt nicht gelaufen: Secretary nicht erreichbar'])
    expect(attribute.buch_pruefung).toMatchObject({ anzahl: 0, fehler: 'Secretary nicht erreichbar' })
  })

  it('schneidet bei kleinem Fenster in mehrere Aufrufe, keiner bekommt das ganze Buch', async () => {
    const e = await fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 10_000)
    const fenster = aufrufe.filter(istFenster)
    expect(fenster.length).toBeGreaterThanOrEqual(1)
    expect(e.chapters.filter((c) => c.summary).length).toBe(9)
  })

  it('fragt fehlende Zusammenfassungen gezielt nach', async () => {
    ausgelassen = 'k8'
    const meldungen: string[] = []
    const e = await fuehreBuchAblaufAus(rahmen(meldungen), BUCH_TRANSKRIPT, 200_000)
    const nachfrage = aufrufe.filter(istFenster)[1]
    expect(nachfrage.text).toContain('=== [k8]')
    expect(nachfrage.text).not.toContain('=== [k4]')
    // Keine Nachfrage für einen Eintrag, den der Aufruf als reine Liste gemeldet hat.
    expect(nachfrage.text).not.toContain('=== [k10]')
    expect(e.chapters.find((c) => c.order === 8)?.summary).toMatch(/k8/)
    expect(e.befunde).toEqual([])
  })

  it('gibt dem Ganzes-Aufruf Vorspann und Gerüst statt des Rohtexts', async () => {
    const e = await fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 200_000)
    expect(e.eingabeGanzes).toContain('# Vorspann (Seiten 1–4, Wortlaut)')
    expect(e.eingabeGanzes).toContain('CC BY-SA 3.0')
    expect(e.eingabeGanzes).toContain('## Vorwort — Berta Vorne (S. 5–5)')
    expect(e.eingabeGanzes).not.toContain('Erinnerung und Identität halten die Wälder zusammen.')
  })

  it('scheitert laut, wenn kein Eintrag Inhalt hat', async () => {
    listen = new Set(['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 'k10'])
    await expect(fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 200_000)).rejects.toThrow(/Kein Eintrag des Inhaltsverzeichnisses hat eine Zusammenfassung/)
  })

  it('scheitert laut ohne Seitenmarker', async () => {
    await expect(fuehreBuchAblaufAus(rahmen(), 'kein Marker', 200_000)).rejects.toThrow(/Seitenmarker/)
  })
})
