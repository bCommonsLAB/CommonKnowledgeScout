/**
 * Template-Phase nimmt die vorgelegte Antwort an: Marke am Job und Antwort
 * im Feed gehoeren zusammen; fehlt eines, scheitert der Job, statt still den
 * Secretary zu rufen.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: vi.fn() }))

import { leseVorgelegtEingang, nimmVorgelegteAntwortAn, verlangeEingangFuerMarke } from '@/lib/external-jobs/vorgelegt/vorgelegt-annehmen'
import { fingerabdruck, type VorgelegtMarke } from '@/lib/external-jobs/vorgelegt/vorgelegte-antwort'

const VORLAGE = '---\ntitle: {{title|Titel}}\nsummary: {{summary|Zusammenfassung}}\n---\n\n{{bodyResponse|Text}}'
const ANTWORT = JSON.stringify({ felder: { title: 'Ein Titel', summary: 'S', bodyResponse: 'B' } })
const marke = (json: string): VorgelegtMarke => ({ modell: 'anthropic/claude-haiku-4-5', antwortFingerabdruck: fingerabdruck(json), kurzAnnehmen: false })

describe('leseVorgelegtEingang', () => {
  it('ohne Marke und ohne Antwort: normaler Job', () => {
    expect(leseVorgelegtEingang(null, undefined)).toBeNull()
  })

  it('Marke und passende Antwort: Eingang', () => {
    expect(leseVorgelegtEingang(marke(ANTWORT), ANTWORT)).toEqual({ marke: marke(ANTWORT), antwortJson: ANTWORT })
  })

  it('wirft bei Marke ohne Antwort, Antwort ohne Marke und falschem Fingerabdruck', () => {
    expect(() => leseVorgelegtEingang(marke(ANTWORT), undefined)).toThrow(/Feed liefert keine/)
    expect(() => leseVorgelegtEingang(null, ANTWORT)).toThrow(/keine Marke/)
    expect(() => leseVorgelegtEingang(marke(ANTWORT), `${ANTWORT} `)).toThrow(/Fingerabdruck/)
  })
})

describe('verlangeEingangFuerMarke — Riegel gegen stilles Rechnen mit dem Secretary', () => {
  it('laesst Jobs ohne Marke und Jobs mit Marke UND Antwort durch', () => {
    expect(() => verlangeEingangFuerMarke({ template: 'x' }, undefined)).not.toThrow()
    expect(() => verlangeEingangFuerMarke({ vorgelegt: marke(ANTWORT) }, { marke: marke(ANTWORT), antwortJson: ANTWORT })).not.toThrow()
  })

  it('wirft bei Marke ohne Antwort (z. B. Neustart ueber die Start-Route)', () => {
    expect(() => verlangeEingangFuerMarke({ vorgelegt: marke(ANTWORT) }, undefined)).toThrow(/nicht neu starten/)
  })
})

describe('nimmVorgelegteAntwortAn', () => {
  function aufbau() {
    const ereignisse: Array<{ name: string; attributes?: Record<string, unknown> }> = []
    const repo = { traceAddEvent: async (_id: string, e: { name: string; attributes?: Record<string, unknown> }) => { ereignisse.push(e) } }
    const args = (antwortJson: string) => ({
      ctx: { jobId: 'j1' }, repo, vorlage: VORLAGE, transkript: 'Ein Text ohne Seitenmarker.', eingang: { marke: marke(antwortJson), antwortJson },
    }) as unknown as Parameters<typeof nimmVorgelegteAntwortAn>[0]
    return { ereignisse, args }
  }

  it('liefert die Felder als Antwort der Transformation, mit dem Modell des Agenten', async () => {
    const { ereignisse, args } = aufbau()
    const r = await nimmVorgelegteAntwortAn(args(ANTWORT))
    expect(r.tr).toEqual({ meta: { title: 'Ein Titel', summary: 'S', bodyResponse: 'B' }, llmModel: 'anthropic/claude-haiku-4-5' })
    expect(r.buch).toEqual({ an: false, buchVorlage: false })
    expect(ereignisse.map((e) => e.name)).toEqual(['vorgelegt_angenommen'])
    expect(ereignisse[0].attributes).toMatchObject({ modell: 'anthropic/claude-haiku-4-5', felder: 3, buch: false })
  })

  it('scheitert mit der Fehlerliste und meldet vorgelegt_abgelehnt', async () => {
    const { ereignisse, args } = aufbau()
    const schlecht = JSON.stringify({ felder: { title: 'T', erfunden: 1 } })
    await expect(nimmVorgelegteAntwortAn(args(schlecht))).rejects.toThrow(/abgelehnt: Felder, nach denen die Vorlage nicht fragt: erfunden/)
    expect(ereignisse.map((e) => e.name)).toEqual(['vorgelegt_abgelehnt'])
  })
})
