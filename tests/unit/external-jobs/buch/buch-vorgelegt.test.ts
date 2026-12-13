/**
 * Vorgelegte Zusammenfassungen eines Agenten (Weg B, Owner 13.12.2026):
 * Der Plan nennt dieselben Schluessel wie der Ablauf mit dem Secretary, und
 * aus denselben Zusammenfassungen entsteht dasselbe Ergebnis. Luecken,
 * fremde Schluessel und zu kurze Texte werden laut abgelehnt.
 */
import { describe, expect, it, vi } from 'vitest'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from './buch-fixture'

const SATZ = (s: string) => `Satz eins zu ${s}. Satz zwei. Satz drei. Satz vier.`

vi.mock('@/lib/external-jobs/template-run', () => ({
  runTemplateTransform: vi.fn(async (a: { templateContent: string; extractedText: string }) => {
    if (a.templateContent.includes('eintraege:')) return { meta: { eintraege: VERZEICHNIS_ANTWORT } }
    if (a.templateContent.includes('auffaelligkeiten:')) return { meta: { auffaelligkeiten: [] } }
    const schluessel = [...a.extractedText.matchAll(/=== \[([\w-]+)\]/g)].map((m) => m[1])
    // k10 ist das Sachregister: eine reine Liste.
    return { meta: { kapitel: schluessel.map((s) => (s === 'k10' ? { schluessel: s, inhalt: false, summary: '' } : { schluessel: s, summary: SATZ(s), keywords: ['commons', s] })) } }
  }),
}))

import { fuehreBuchAblaufAus } from '@/lib/external-jobs/buch/buch-ablauf'
import type { BuchRahmen } from '@/lib/external-jobs/buch/buch-aufrufe'
import { planeBuch } from '@/lib/external-jobs/buch/buch-plan'
import { buchAusVorgelegtem } from '@/lib/external-jobs/buch/buch-vorgelegt'
import type { Zusammenfassung } from '@/lib/external-jobs/buch/buch-eingaben'

function alle(schluessel: string[]): Record<string, Zusammenfassung> {
  return Object.fromEntries(schluessel.map((s) => [s, { summary: SATZ(s), keywords: ['commons', s] }]))
}

describe('planeBuch', () => {
  it('nennt Stuecke aus dem Wortlaut und Teile aus Unterkapiteln', () => {
    const { plan, befunde } = planeBuch(BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT, 200_000)
    expect(befunde).toEqual([])
    expect(plan.stuecke.map((s) => s.schluessel)).toEqual(['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 'k10'])
    expect(plan.teile.map((t) => [t.schluessel, t.grund, t.aus])).toEqual([
      ['t3', 'unterkapitel', ['k4', 'k5']],
      ['t6', 'unterkapitel', ['k8', 'k9']],
      ['t7', 'unterkapitel', ['k8', 'k9']],
    ])
    expect(plan.erwartet).toEqual(['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 'k10', 't3', 't6', 't7'])
    expect(plan.verzeichnis).toEqual({ vonSeite: 3, bisSeite: 4 })
    expect(plan.stuecke.find((s) => s.schluessel === 'k8')).toMatchObject({ titel: 'Die Wälder im Tal. Über Erinnerung', autor: 'Emil Wald', vonSeite: 10, bisSeite: 11, abschnitt: false })
  })

  it('teilt ein ueberlanges Kapitel in Abschnitte und verlangt dafuer einen Teil', () => {
    const lang = BUCH_TRANSKRIPT
      .replace('--- Seite 8 ---\n', `--- Seite 8 ---\n${'Langer Text. '.repeat(900)}`)
      .replace('--- Seite 7 ---\n', `--- Seite 7 ---\n${'Langer Text. '.repeat(900)}`)
    const { plan } = planeBuch(lang, VERZEICHNIS_ANTWORT, 12_000)
    expect(plan.stuecke.filter((s) => s.abschnitt).map((s) => s.schluessel)).toEqual(['k4-1', 'k4-2'])
    expect(plan.teile.find((t) => t.schluessel === 't4')).toMatchObject({ grund: 'ueberlang', aus: ['k4-1', 'k4-2'], einleitung: null })
    // Der Teil darueber stuetzt sich auf t4, nicht auf ein k4, das es nicht gibt.
    expect(plan.teile.find((t) => t.schluessel === 't3')?.aus).toEqual(['t4', 'k5'])
  })

  it('wirft ohne belegbaren Eintrag und bei falscher Form', () => {
    expect(() => planeBuch(BUCH_TRANSKRIPT, [{ title: 'Erfunden', level: 1, page: 3, author: '' }], 200_000)).toThrow(/kein Eintrag belegen/)
    expect(() => planeBuch(BUCH_TRANSKRIPT, 'kein array', 200_000)).toThrow(/eintraege/)
  })
})

describe('buchAusVorgelegtem', () => {
  // k10 (Sachregister) meldet der Agent als reine Liste statt es zusammenzufassen.
  const erwartet = ['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 't3', 't6', 't7']
  const ohneInhalt = ['k10']

  it('liefert dasselbe Ergebnis wie der Ablauf mit dem Secretary', async () => {
    const rahmen: BuchRahmen = { ctx: { jobId: 'j1' } as BuchRahmen['ctx'], lang: 'de', kontext: {}, melde: async () => {} }
    const mitModell = await fuehreBuchAblaufAus(rahmen, BUCH_TRANSKRIPT, 200_000)
    const vorgelegt = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: alle(erwartet), ohneInhalt }, 200_000, false)
    expect(vorgelegt.fehler).toEqual([])
    expect(vorgelegt.ergebnis).toEqual({ ...mitModell, aufrufe: 0 })
    expect(vorgelegt.ergebnis?.chapters.some((c) => c.title === 'Sachregister')).toBe(false)
    expect(vorgelegt.ergebnis?.weggelassen.map((w) => w.title)).toEqual(['Sachregister'])
  })

  it('verlangt je Stück eine Zusammenfassung oder die Meldung „ohne Inhalt"', () => {
    const r = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: alle(erwartet), ohneInhalt: [] }, 200_000, false)
    expect(r.ergebnis).toBeNull()
    expect(r.fehler).toHaveLength(1)
    expect(r.fehler[0]).toMatch(/fehlt für: k10\. .*"inhalt": false/)
  })

  it('ein Teil aus lauter Listen bekommt keine Zusammenfassung — vorgelegt ist sie ein Fehler', () => {
    const ohne = ['k8', 'k9', 'k10']
    const nurKapitelEins = alle(['k1', 'k2', 'k4', 'k5', 't3'])
    const gut = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: nurKapitelEins, ohneInhalt: ohne }, 200_000, false)
    expect(gut.fehler).toEqual([])
    expect(gut.ergebnis?.chapters.map((c) => c.order)).toEqual([1, 2, 3, 4, 5])
    const zuViel = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: { ...nurKapitelEins, ...alle(['t7']) }, ohneInhalt: ohne }, 200_000, false)
    expect(zuViel.ergebnis).toBeNull()
    expect(zuViel.fehler[0]).toMatch(/bekommen selbst keine: t7/)
  })

  it('lehnt eine Antwort ab, in der kein Stück Inhalt hat', () => {
    const r = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: {}, ohneInhalt: ['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 'k10'] }, 200_000, false)
    expect(r.ergebnis).toBeNull()
    expect(r.fehler).toEqual(['Kein Stück hat eine Zusammenfassung (alle als „ohne Inhalt" gemeldet); ohne Gliederung kein Ergebnis.'])
  })

  it('ein Teil mit Bestandteilen, die Inhalt haben, lässt sich nicht als „ohne Inhalt" melden', () => {
    const r = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: alle(erwartet.filter((s) => s !== 't3')), ohneInhalt: ['k10', 't3'] }, 200_000, false)
    expect(r.fehler[0]).toMatch(/fehlt für: t3/)
  })

  it('lehnt fehlende, fremde und zu kurze Zusammenfassungen mit Liste ab', () => {
    const z = alle(erwartet.filter((s) => s !== 'k8'))
    z.k99 = { summary: SATZ('k99'), keywords: [] }
    z.t3 = { summary: 'Nur ein Satz.', keywords: [] }
    const r = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: z, ohneInhalt }, 200_000, false)
    expect(r.ergebnis).toBeNull()
    expect(r.fehler).toHaveLength(3)
    expect(r.fehler[0]).toMatch(/nicht kennt: k99/)
    expect(r.fehler[1]).toMatch(/fehlt für: k8/)
    expect(r.fehler[2]).toMatch(/t3 \(1\)/)
  })

  it('kurzAnnehmen macht aus einer kurzen Zusammenfassung einen Befund', () => {
    const z = alle(erwartet)
    z.k1 = { summary: 'Ein Satz. Noch einer.', keywords: [] }
    const r = buchAusVorgelegtem(BUCH_TRANSKRIPT, { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen: z, ohneInhalt }, 200_000, true)
    expect(r.fehler).toEqual([])
    expect(r.ergebnis?.befunde.join(' ')).toMatch(/kürzer als 4 Sätze.*k1 \(2\)/)
    expect(r.ergebnis?.chapters[0].summary).toBe('Ein Satz. Noch einer.')
  })
})
