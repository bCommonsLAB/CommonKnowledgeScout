/** Welle BR4: Bild-Abgleich und Klartext der Befunde (reine Funktionen). */
import { describe, expect, it } from 'vitest'
import { blobBildNamen, bilderStand } from '@/lib/website-seite/seite-bilder'
import { befundeAlsZeilen } from '@/lib/website-seite/befunde-text'

const P = 'https://blob.example/knowledgescout/lib-1/website/images/'

describe('blobBildNamen', () => {
  it('sammelt Hero-Bild und Bilder im Text, nur aus dem Blob DIESER Library, ohne Doppelte', () => {
    const md = `![a](${P}a.jpg)\n![b](${P}b%20x.png?v=2)\n![c](https://fremd.example/c.jpg)\n![d](${P}a.jpg)`
    expect(blobBildNamen(md, `${P}hero.jpg`, P).sort()).toEqual(['a.jpg', 'b x.png', 'hero.jpg'])
  })
  it('ohne Bilder: leer', () => {
    expect(blobBildNamen('Text', undefined, P)).toEqual([])
  })
})

describe('bilderStand', () => {
  it('trennt Blob, fehlt aber im Storage, fehlt ganz', () => {
    const r = bilderStand(['a.jpg', 'b.jpg', 'c.jpg'], new Set(['a.jpg']), new Set(['b.jpg']))
    expect(r).toEqual([
      { name: 'a.jpg', stand: 'im-blob' },
      { name: 'b.jpg', stand: 'fehlt-im-blob', imStorage: true },
      { name: 'c.jpg', stand: 'fehlt-im-blob', imStorage: false },
    ])
  })
})

describe('befundeAlsZeilen', () => {
  const leer = { fehler: [], warnungen: [], bilder: [], publiziert: null, fremde: null }
  it('sauber und unveroeffentlicht: Freigabe-Zeile zuerst, dann Hinweis', () => {
    const z = befundeAlsZeilen(leer)
    expect(z[0].art).toBe('ok')
    expect(z.at(-1)?.text).toContain('noch nicht veröffentlicht')
  })
  it('Fehler und Warnung stehen im Klartext, Bild aus web/images wird angekuendigt', () => {
    const z = befundeAlsZeilen({
      ...leer, fehler: ['Bild "x.jpg" fehlt'], warnungen: ['hero_layout unbekannt'],
      bilder: [{ name: 'h.jpg', stand: 'fehlt-im-blob', imStorage: true }],
    })
    expect(z.map((r) => r.art).slice(0, 2)).toEqual(['fehler', 'warnung'])
    expect(z.some((r) => r.text.includes('h.jpg') && r.text.includes('mitveröffentlicht'))).toBe(true)
    expect(z.some((r) => r.art === 'ok' && r.text.startsWith('Keine Fehler'))).toBe(false)
  })
})
