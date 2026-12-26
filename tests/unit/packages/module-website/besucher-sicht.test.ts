/**
 * Tuerschild (Owner 25.12.2026): Attribut `sichtbar=teilnehmende` und was von
 * einer Seite fuer Fremde uebrig bleibt — reine Regeln des Website-Pakets.
 */
import { describe, expect, it } from 'vitest'
import { besucherSicht, istTuerschild, parseWebsiteSections } from '@ks/module-website'

const abschnitt = (attrs: string, text: string) => `<!-- section ${attrs} -->\n${text}\n<!-- /section -->`
const WIR = { wirRaum: true, rasterUnterSeite: true }
const OEFFENTLICH = { wirRaum: false, rasterUnterSeite: true }

describe('Attribut sichtbar', () => {
  it('teilnehmende an jedem Sektionstyp, sonst fehlt das Feld', () => {
    for (const layout of ['text-only', 'image-left', 'video', 'story', 'banner', 'contact-form']) {
      expect(parseWebsiteSections(abschnitt(`layout=${layout} sichtbar=teilnehmende`, '## A'))[0].nurTeilnehmende).toBe(true)
      expect(parseWebsiteSections(abschnitt(`layout=${layout}`, '## A'))[0]).not.toHaveProperty('nurTeilnehmende')
    }
  })

  it.each([
    'sichtbar=alle', 'sichtbar="Teilnehmende"', 'Sichtbar=teilnehmende', 'sichtbarkeit=teilnehmende',
    'sichtbar=“teilnehmende”', 'sichtbar', 'sichbar=teilnehmende', "sichtbar='teilnehmende'",
  ])('ungueltig wird laut abgelehnt: %s', (attr) => {
    expect(() => parseWebsiteSections(abschnitt(`layout=text-only ${attr}`, 'Geheim'))).toThrow()
  })

  it('Marker ohne Ende oder mit falschem Namen: Fehler, sobald das Attribut vorkommt', () => {
    expect(() => parseWebsiteSections(`<!-- section sichtbar=teilnehmende -->\nGeheim\n${abschnitt('', 'B')}`)).toThrow(/Marker/)
    expect(() => parseWebsiteSections('<!-- Section sichtbar=teilnehmende -->\nGeheim\n<!-- /Section -->')).toThrow(/Marker/)
    expect(() => parseWebsiteSections(abschnitt('kicker="a > b" sichtbar=teilnehmende', 'Geheim'))).toThrow(/Marker/)
  })

  it('Wort im Kicker ist kein Schutz-Attribut', () => {
    expect(parseWebsiteSections(abschnitt('kicker="Fuer Teilnehmende"', 'A'))[0].nurTeilnehmende).toBeUndefined()
  })
})

describe('besucherSicht', () => {
  it('oeffentliche Seite ohne Attribut: Text bleibt Zeichen fuer Zeichen gleich', () => {
    const md = [abschnitt('layout=text-only', 'A'), 'Zwischentext', abschnitt('layout=story', '## F'), abschnitt('layout=topics', ''), abschnitt('layout=banner', '')].join('\n')
    expect(besucherSicht(md, OEFFENTLICH)).toMatchObject({ markdown: md, geschuetzt: [], bannerGeschuetzt: false })
  })

  it('Wir-Raum: Fragen, Themen und Banner ohne Attribut geschuetzt, Nachbarn ergeben EIN Tuerschild', () => {
    const md = [abschnitt('layout=text-only', 'Offen'), abschnitt('layout=story bg=mint', '## Fragen\nFRAGEN-TEXT'), abschnitt('layout=topics', 'THEMEN'), abschnitt('layout=banner', 'LISTE'), abschnitt('layout=text-only', 'Ende')].join('\n')
    const { markdown, geschuetzt, bannerGeschuetzt } = besucherSicht(md, WIR)
    const teile = parseWebsiteSections(markdown)
    expect(teile.map(istTuerschild)).toEqual([false, true, false])
    expect(teile[1].bg).toBe('mint')
    expect(markdown).not.toMatch(/FRAGEN-TEXT|THEMEN|LISTE/)
    expect(geschuetzt.map((g) => g.nummer)).toEqual([2, 3, 4])
    expect(bannerGeschuetzt).toBe(true)
  })

  it('Wir-Raum: das angehaengte Raster wird zum Tuerschild am Ende, ausser es ist aus', () => {
    const offen = besucherSicht('Nur Text ohne Marker', WIR)
    expect(parseWebsiteSections(offen.markdown).map(istTuerschild)).toEqual([false, true])
    expect(offen.markdown).toContain('Nur Text ohne Marker')
    expect(besucherSicht('Nur Text ohne Marker', { wirRaum: true, rasterUnterSeite: false }).markdown).toBe('Nur Text ohne Marker')
    // Endet die Seite schon mit einem Tuerschild, kommt kein zweites dazu
    expect(parseWebsiteSections(besucherSicht(abschnitt('sichtbar=teilnehmende', 'X'), WIR).markdown)).toHaveLength(1)
  })

  it('oeffentlich: nur markierte Abschnitte; Bild, Link und Text ausserhalb der Marker gehen nicht mit', () => {
    const md = [abschnitt('layout=text-only', 'Offen'), 'VERIRRT', abschnitt('layout=image-left sichtbar=teilnehmende kicker="GEHEIM"', '![x](https://b.example/geheim.png)\n[l](https://l.example/geheim)'), abschnitt('layout=story', '## F')].join('\n')
    const { markdown } = besucherSicht(md, OEFFENTLICH)
    expect(markdown).not.toMatch(/geheim|VERIRRT/i)
    expect(markdown).toContain('layout=story')
  })

  it('geschuetzte Fragen nehmen die Themen mit; zweimal angewandt aendert nichts', () => {
    const md = [abschnitt('layout=story sichtbar=teilnehmende', '## F'), abschnitt('layout=text-only', 'T'), abschnitt('layout=topics', '')].join('\n')
    const einmal = besucherSicht(md, OEFFENTLICH)
    expect(parseWebsiteSections(einmal.markdown).map(istTuerschild)).toEqual([true, false, true])
    expect(parseWebsiteSections(besucherSicht(einmal.markdown, OEFFENTLICH).markdown)).toEqual(parseWebsiteSections(einmal.markdown))
  })

  it('Wir-Raum mit unpaarigen Markern: wirft statt zu raten', () => {
    expect(() => besucherSicht(`<!-- section layout=text-only -->\nA\n${abschnitt('layout=story', 'F')}`, WIR)).toThrow(/Marker/)
  })
})
