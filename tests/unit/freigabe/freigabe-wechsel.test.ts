/**
 * Wechsel der Freigabe (E16, Welle F4): reine Regeln — welcher Wechsel geht,
 * wann die Rueckfrage kommt, wie tote Adressen aus Frontmatter und Fragmenten
 * verschwinden.
 */
import { describe, expect, it } from 'vitest'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import {
  RUECKFRAGE_ZU_INTERN,
  fragmenteOhneToteAdressen,
  patchOhneToteAdressen,
  pruefeWechsel,
} from '@/lib/freigabe/freigabe-wechsel'

const oeffentlich = { freigabe: 'oeffentlich' as const, ausBestandsregel: false }
const ohneFeld = { freigabe: 'oeffentlich' as const, ausBestandsregel: true }
const intern = { freigabe: 'intern' as const, ausBestandsregel: false }

describe('pruefeWechsel', () => {
  it('ohne Twin: nichts zu wechseln (Fehler mit Klartext)', () => {
    expect(() => pruefeWechsel({ bestehend: null, angefragt: 'intern', mindest: 'oeffentlich', bestaetigt: true }))
      .toThrow(/noch keinen Twin/)
  })

  it('oeffentlich → intern ohne Bestaetigung: Rueckfrage mit Hinweis auf kopierte Adressen', () => {
    const e = pruefeWechsel({ bestehend: oeffentlich, angefragt: 'intern', mindest: 'oeffentlich', bestaetigt: false })
    expect(e).toEqual({ ergebnis: 'rueckfrage', art: 'zu-intern', alt: 'oeffentlich', neu: 'intern', text: RUECKFRAGE_ZU_INTERN })
    expect(RUECKFRAGE_ZU_INTERN).toMatch(/kopiert/)
  })

  it('Datei ohne Feld (Bestand) → intern mit Bestaetigung: erlaubt', () => {
    expect(pruefeWechsel({ bestehend: ohneFeld, angefragt: 'intern', mindest: 'oeffentlich', bestaetigt: true }))
      .toEqual({ ergebnis: 'erlaubt', art: 'zu-intern', alt: 'oeffentlich', neu: 'intern' })
  })

  it('intern → oeffentlich: ohne Rueckfrage, wenn die Mindest-Freigabe es erlaubt', () => {
    expect(pruefeWechsel({ bestehend: intern, angefragt: 'oeffentlich', mindest: 'oeffentlich', bestaetigt: false }))
      .toEqual({ ergebnis: 'erlaubt', art: 'zu-oeffentlich', alt: 'intern', neu: 'oeffentlich' })
  })

  it('intern → oeffentlich bei Mindest-Freigabe intern: Fehler (je Datei nur strenger)', () => {
    expect(() => pruefeWechsel({ bestehend: intern, angefragt: 'oeffentlich', mindest: 'intern', bestaetigt: true }))
      .toThrow(FreigabeFehler)
  })

  it('intern → intern: Aufraeumen, auch nur nach Rueckfrage', () => {
    expect(pruefeWechsel({ bestehend: intern, angefragt: 'intern', mindest: 'intern', bestaetigt: false }).ergebnis).toBe('rueckfrage')
    expect(pruefeWechsel({ bestehend: intern, angefragt: 'intern', mindest: 'intern', bestaetigt: true }))
      .toEqual({ ergebnis: 'erlaubt', art: 'intern-aufraeumen', alt: 'intern', neu: 'intern' })
  })

  it('oeffentlich → oeffentlich: nichts zu tun, Fehler', () => {
    expect(() => pruefeWechsel({ bestehend: ohneFeld, angefragt: 'oeffentlich', mindest: 'oeffentlich', bestaetigt: true }))
      .toThrow(/schon „Öffentlich“/)
  })

  it('unbekannter Wert: Fehler, kein Ersatz', () => {
    expect(() => pruefeWechsel({ bestehend: oeffentlich, angefragt: 'geheim', mindest: 'oeffentlich', bestaetigt: true }))
      .toThrow(FreigabeFehler)
  })
})

describe('patchOhneToteAdressen', () => {
  const tot = 'https://ablage.example/lib/books/q1/abc.jpeg'
  const tote = new Set([tot, 'https://ablage.example/lib/books/q1/a.pdf'])

  it('Skalar mit toter Adresse → null, Listen und JSON-Listen verlieren nur tote Eintraege', () => {
    const patch = patchOhneToteAdressen({
      coverImageUrl: tot,
      url: 'https://ablage.example/lib/books/q1/a.pdf',
      galleryImageUrls: JSON.stringify([tot, 'https://andere.example/x.jpeg']),
      attachments_url: [tot],
      title: 'Titel',
      tags: '["a"]',
    }, tote)
    expect(patch).toEqual({
      coverImageUrl: null,
      url: null,
      galleryImageUrls: JSON.stringify(['https://andere.example/x.jpeg']),
      attachments_url: [],
    })
  })

  it('ohne tote Adressen: leerer Patch (oeffentlich bleibt unberuehrt)', () => {
    expect(patchOhneToteAdressen({ coverImageUrl: tot, title: '[kein json' }, new Set())).toEqual({})
    expect(patchOhneToteAdressen({ title: '[kein json' }, tote)).toEqual({})
  })
})

describe('fragmenteOhneToteAdressen', () => {
  it('nur Fragmente mit toter Adresse, ohne url, mit fileId', () => {
    const tote = new Set(['https://ablage.example/x.jpeg'])
    const ergebnis = fragmenteOhneToteAdressen([
      { name: 'img-0.jpeg', url: 'https://ablage.example/x.jpeg', fileId: 'f1', kind: 'image' },
      { name: 'img-1.jpeg', url: 'https://ablage.example/bleibt.jpeg' },
      { name: 'img-2.jpeg', fileId: 'f2' },
    ], tote)
    expect(ergebnis).toEqual([{ name: 'img-0.jpeg', fileId: 'f1', kind: 'image' }])
  })
})
