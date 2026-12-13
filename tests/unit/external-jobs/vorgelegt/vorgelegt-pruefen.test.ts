/**
 * Pruefung der vorgelegten Antwort gegen Vorlage und Transkript (Weg B).
 * Dieselbe Funktion laeuft im Werkzeug (vor dem Job) und im Job (massgeblich).
 */
import { describe, expect, it } from 'vitest'
import { bestimmeVorlagenWeg, felderDerVorlage, pruefeVorgelegteAntwort } from '@/lib/external-jobs/vorgelegt/vorgelegt-pruefen'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from '../buch/buch-fixture'

const EINFACH = `---
docType: artikel
title: {{title|Titel wörtlich}}
shortTitle: {{shortTitle|Kurztitel}}
tags: {{tags|Array}}
---

## {{title}}

{{bodyResponse|Zusammenfassung in Markdown}}

--- systemprompt
Antworte als JSON. Beispiel: {{beispiel|nicht gemeint}}`

const BUCH = `---
docType: book
chapters_from_source: true
chapters_window_chars: 10000
title: {{title|Titel}}
summary: {{summary|Zusammenfassung}}
chapters: {{chapters|Kapitel}}
toc: {{toc|Verzeichnis}}
coverImageUrl: {{coverImageUrl|Bild}}
---

{{bodyResponse|Text}}`

const LANGES_BUCH = BUCH_TRANSKRIPT.replace(/(--- Seite 6 ---\nOUVERTÜRE\n\n)/, `$1${'Langer Text. '.repeat(2_000)}`)
const SATZ = (s: string) => `Satz eins zu ${s}. Satz zwei. Satz drei. Satz vier.`

describe('felderDerVorlage / bestimmeVorlagenWeg', () => {
  it('nimmt Felder mit Frage aus Frontmatter und Body, nicht aus dem Systemprompt', () => {
    expect(felderDerVorlage(EINFACH)).toEqual(['title', 'shortTitle', 'tags', 'bodyResponse'])
  })

  it('ohne Schalter: ein Aufruf, Vorlage unveraendert', () => {
    const weg = bestimmeVorlagenWeg(EINFACH, LANGES_BUCH)
    expect(weg).toMatchObject({ buchVorlage: false, weiche: null, vorlage: EINFACH })
  })

  it('Buch-Ablauf: chapters, toc und coverImageUrl gehoeren nicht zur Antwort', () => {
    const weg = bestimmeVorlagenWeg(BUCH, LANGES_BUCH)
    expect(weg.weiche).toMatchObject({ buchAblauf: true, grund: 'buch' })
    expect(weg.felder).toEqual(['title', 'summary', 'bodyResponse'])
    expect(weg.vorlage).toContain('Hinweis zum Buch-Ablauf')
  })

  it('Buch-Vorlage, kurzes Werk: ein Aufruf mit der vollen Vorlage', () => {
    const weg = bestimmeVorlagenWeg(BUCH.replace('chapters_window_chars: 10000\n', ''), BUCH_TRANSKRIPT)
    expect(weg.weiche).toMatchObject({ buchAblauf: false, grund: 'passt_in_ein_fenster' })
    expect(weg.felder).toContain('chapters')
  })
})

describe('pruefeVorgelegteAntwort — ein Aufruf', () => {
  const pruefe = (felder: Record<string, unknown>, buch: unknown = null) =>
    pruefeVorgelegteAntwort({ vorlage: EINFACH, transkript: 'Text ohne Seiten.', antwort: { felder, buch: buch as never }, kurzAnnehmen: false })

  it('nimmt eine Antwort auf die Felder an und normalisiert wie beim Secretary', () => {
    const p = pruefe({ title: 'Ein Titel', shortTitle: 'Kurz und knapp.', tags: ['a'], bodyResponse: 'Text' })
    expect(p.fehler).toEqual([])
    expect(p.hinweise).toEqual([])
    expect(p.felder).toEqual({ title: 'Ein Titel', shortTitle: 'Kurz und knapp', tags: ['a'], bodyResponse: 'Text' })
    expect(p.buch).toBeNull()
  })

  it('meldet leere Felder als Hinweis', () => {
    const p = pruefe({ title: 'Ein Titel', tags: [] })
    expect(p.fehler).toEqual([])
    expect(p.hinweise[0]).toMatch(/ohne Wert: shortTitle, tags, bodyResponse/)
  })

  it('lehnt fremde Felder, eine leere Antwort und einen Block buch ab', () => {
    expect(pruefe({ title: 'T', docType: 'artikel', chapters: [] }).fehler[0]).toMatch(/nicht fragt: docType, chapters/)
    expect(pruefe({}).fehler[0]).toMatch(/kein einziges Feld/)
    const mitBuch = pruefe({ title: 'T' }, { verzeichnis: [], zusammenfassungen: {} })
    expect(mitBuch.fehler[0]).toMatch(/keinen Buch-Ablauf.*nicht zulässig/)
    expect(mitBuch.felder).toBeNull()
  })
})

describe('pruefeVorgelegteAntwort — Buch', () => {
  // Die Ouvertuere ist im langen Buch laenger als ein Fenster: Abschnitt k2-1 und Teil t2 statt k2.
  // k10 (Sachregister) ist eine reine Liste und wird als „ohne Inhalt" gemeldet.
  const schluessel = ['k1', 'k2-1', 'k4', 'k5', 'k8', 'k9', 'k10', 't2', 't3', 't6', 't7']
  const zusammenfassungen = Object.fromEntries(schluessel.filter((s) => s !== 'k10').map((s) => [s, { summary: SATZ(s), keywords: [s] }]))
  const ohneInhalt = ['k10']
  const felder = { title: 'Muster des Teilens', summary: 'S', bodyResponse: 'B' }

  it('verlangt den Block buch, wenn die Weiche den Buch-Ablauf waehlt', () => {
    const p = pruefeVorgelegteAntwort({ vorlage: BUCH, transkript: LANGES_BUCH, antwort: { felder, buch: null }, kurzAnnehmen: false })
    expect(p.fehler[0]).toMatch(/Buch-Ablauf.*braucht den Block "buch"/)
  })

  it('baut Kapitel und Verzeichnis aus Geruest und Zusammenfassungen', () => {
    const p = pruefeVorgelegteAntwort({
      vorlage: BUCH, transkript: LANGES_BUCH, antwort: { felder, buch: { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen, ohneInhalt } }, kurzAnnehmen: false,
    })
    expect(p.fehler).toEqual([])
    expect(p.buch?.chapters).toHaveLength(9)
    expect(p.buch?.toc).toHaveLength(10)
    expect(p.buch?.weggelassen).toMatchObject([{ title: 'Sachregister', grund: 'ohne_inhalt' }])
    expect(p.buch?.chapters[0]).toMatchObject({ title: 'Vorwort', startPage: 5, summary: SATZ('k1') })
    expect(p.buch?.toc[0]).toEqual({ title: 'Vorwort', page: 3, level: 1 })
    expect(p.buch?.pages).toBe(13)
    expect(p.plan?.erwartet).toEqual(schluessel)
  })

  it('lehnt chapters in den Feldern ab — die setzt der Ablauf', () => {
    const p = pruefeVorgelegteAntwort({
      vorlage: BUCH, transkript: LANGES_BUCH,
      antwort: { felder: { ...felder, chapters: [] }, buch: { verzeichnis: VERZEICHNIS_ANTWORT, zusammenfassungen, ohneInhalt } }, kurzAnnehmen: false,
    })
    expect(p.fehler[0]).toMatch(/nicht fragt: chapters.*setzt der Buch-Ablauf/)
    expect(p.buch).toBeNull()
  })
})
