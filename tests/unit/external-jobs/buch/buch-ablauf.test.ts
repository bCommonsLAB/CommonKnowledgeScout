/**
 * Buch-Ablauf Ende zu Ende mit nachgebildetem Transformer (Owner 12.12.2026):
 * Gerüst-Aufruf, Fenster statt Einzelkapitel, Nachfrage bei Luecken, Teile
 * aus Unterkapiteln, Eingabe fuer das Ganze ohne Rohtext.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from './buch-fixture'

const aufrufe: Array<{ vorlage: string; text: string }> = []
let ausgelassen: string | null = null

vi.mock('@/lib/external-jobs/template-run', () => ({
  runTemplateTransform: vi.fn(async (a: { templateContent: string; extractedText: string }) => {
    aufrufe.push({ vorlage: a.templateContent, text: a.extractedText })
    if (a.templateContent.includes('eintraege:')) return { meta: { eintraege: VERZEICHNIS_ANTWORT } }
    const schluessel = [...a.extractedText.matchAll(/=== \[([\w-]+)\]/g)].map((m) => m[1])
    const kapitel = schluessel
      .filter((s) => s !== ausgelassen || (ausgelassen = null, false))
      .map((s) => ({ schluessel: s, summary: `Satz eins zu ${s}. Satz zwei. Satz drei. Satz vier.`, keywords: ['commons', s] }))
    return { meta: { kapitel } }
  }),
}))

import { fuehreBuchAblaufAus } from '@/lib/external-jobs/buch/buch-ablauf'
import type { BuchRahmen } from '@/lib/external-jobs/buch/buch-aufrufe'

function rahmen(meldungen: string[] = []): BuchRahmen {
  return {
    ctx: { jobId: 'j1' } as BuchRahmen['ctx'],
    lang: 'de',
    kontext: {},
    melde: async (name) => { meldungen.push(name) },
  }
}

beforeEach(() => {
  aufrufe.length = 0
  ausgelassen = null
})

describe('fuehreBuchAblaufAus', () => {
  it('passt das kleine Buch in ein Fenster: Gerüst + 1 Fenster + 1 Teile-Aufruf', async () => {
    const meldungen: string[] = []
    const e = await fuehreBuchAblaufAus(rahmen(meldungen), BUCH_TRANSKRIPT, 200_000)
    expect(aufrufe).toHaveLength(3)
    expect(e.aufrufe).toBe(3)
    expect(e.pages).toBe(13)
    expect(meldungen).toContain('buch_geruest')
    // Jedes Kapitel ausser dem Apparat hat eine Zusammenfassung, auch die Teile.
    const ohne = e.chapters.filter((c) => !c.summary).map((c) => c.title)
    expect(ohne).toEqual(['Sachregister'])
    expect(e.chapters.find((c) => c.title === 'KAPITEL II – GESTALTEN')?.summary).toMatch(/t6/)
    expect(e.toc[0]).toEqual({ title: 'Vorwort', page: 3, level: 1 })
    // Überblick: Einträge der obersten Ebene ohne Apparat, jeder mit Zusammenfassung.
    expect(meldungen).toContain('buch_ueberblick')
    const ueberblick = e.chapters.filter((c) => c.overview === true)
    expect(ueberblick.length).toBeGreaterThan(0)
    expect(ueberblick.every((c) => c.level === 1 && typeof c.summary === 'string' && c.summary.length > 0)).toBe(true)
    expect(e.chapters.find((c) => c.title === 'Sachregister')?.overview).toBe(false)
    expect(e.chapters.every((c) => typeof c.overview === 'boolean')).toBe(true)
  })

  it('schneidet bei kleinem Fenster in mehrere Aufrufe, keiner bekommt das ganze Buch', async () => {
    const e = await fuehreBuchAblaufAus(rahmen(), BUCH_TRANSKRIPT, 10_000)
    const fenster = aufrufe.filter((a) => a.vorlage.includes('Ausschnitt eines Werks'))
    expect(fenster.length).toBeGreaterThanOrEqual(1)
    expect(e.chapters.filter((c) => c.summary).length).toBe(9)
  })

  it('fragt fehlende Zusammenfassungen gezielt nach', async () => {
    ausgelassen = 'k8'
    const meldungen: string[] = []
    const e = await fuehreBuchAblaufAus(rahmen(meldungen), BUCH_TRANSKRIPT, 200_000)
    const nachfrage = aufrufe.filter((a) => a.vorlage.includes('Ausschnitt eines Werks'))[1]
    expect(nachfrage.text).toContain('=== [k8]')
    expect(nachfrage.text).not.toContain('=== [k4]')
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

  it('scheitert laut ohne Seitenmarker', async () => {
    await expect(fuehreBuchAblaufAus(rahmen(), 'kein Marker', 200_000)).rejects.toThrow(/Seitenmarker/)
  })
})
