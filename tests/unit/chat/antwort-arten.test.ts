/**
 * Art der Antwort (Owner 01.12.2026): Bezeichnung je benanntem Regelsatz.
 * Rueckwaertskompatibel — reiner Text gilt weiter; nur ein Regelsatz MIT
 * Bezeichnung steht zur Wahl; Schema, Regelwahl und Formular kennen beide Formen.
 */
import { describe, it, expect } from 'vitest'
import * as z from 'zod'
import { antwortArtenAus, pruefeRegelsatzBezeichnung, regelsatzLabel, regelsatzText, ANTWORT_ART_LABEL_MAX } from '@ks/contracts'
import { pruefeAntwortregelnVarianten, waehleAntwortregeln } from '@/lib/chat/antwortregeln'
import { pruefeAntwortregelnFormular, variantenAlsListe, variantenAlsRecord } from '@/lib/chat/antwortregeln-formular'
import { chatConfigSchema } from '@/lib/chat/config'

const VARIANTEN = {
  einladung: { text: 'Ein Absatz je Sitzung.', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je passender Sitzung.' },
  intern: 'Nur fuer die Sektion.',
  leer: { text: 'Text', label: '   ' },
  kurz: { text: 'Knapp.', label: ' Kurzfassung ' },
}

describe('antwortArtenAus', () => {
  it('nur Regelsaetze mit Bezeichnung, in der Reihenfolge der Konfiguration, ohne Regeltext', () => {
    expect(antwortArtenAus(VARIANTEN)).toEqual([
      { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je passender Sitzung.' },
      { name: 'kurz', label: 'Kurzfassung' },
    ])
  })

  it('reiner Text und leere Bezeichnung sind nicht waehlbar — kein geratener Name', () => {
    expect(antwortArtenAus({ intern: 'Text', leer: { text: 'Text', label: '' } })).toEqual([])
    expect(antwortArtenAus(undefined)).toEqual([])
    expect(regelsatzLabel('Text')).toBeUndefined()
  })

  it('regelsatzText liest beide Formen', () => {
    expect(regelsatzText('Text')).toBe('Text')
    expect(regelsatzText({ text: 'Text', label: 'L' })).toBe('Text')
  })
})

describe('Regelwahl und Pruefung mit Bezeichnung', () => {
  it('waehleAntwortregeln liefert den Text beider Formen; ohne Bezeichnung bleibt der Regelsatz ueber rules nutzbar', () => {
    const cfg = { antwortregeln: 'Standard', antwortregelnVarianten: VARIANTEN }
    expect(waehleAntwortregeln(cfg, 'einladung')).toBe('Ein Absatz je Sitzung.')
    expect(waehleAntwortregeln(cfg, 'intern')).toBe('Nur fuer die Sektion.')
    expect(waehleAntwortregeln(cfg, undefined)).toBe('Standard')
    expect(() => waehleAntwortregeln(cfg, 'fehlt')).toThrow(/„fehlt" gibt es in dieser Library nicht/)
  })

  it('Erklaerung ohne Bezeichnung und zu lange Bezeichnung sind Fehler am Regelsatz', () => {
    expect(pruefeRegelsatzBezeichnung('Text')).toEqual([])
    expect(pruefeRegelsatzBezeichnung({ text: 'T', label: 'L', description: 'D' })).toEqual([])
    const f = pruefeAntwortregelnVarianten({ a: { text: 'T', description: 'nur Erklaerung' }, b: { text: 'T', label: 'x'.repeat(ANTWORT_ART_LABEL_MAX + 1) } }, [])
    expect(f.map((v) => v.name)).toEqual(['a', 'b'])
    expect(f[0].fehler[0].grund).toMatch(/Erklärung ohne Bezeichnung/)
    expect(f[1].fehler[0].grund).toMatch(/höchstens 60/)
  })

  it('das Server-Schema behaelt Bezeichnung und Erklaerung (nicht still verworfen) und nimmt reinen Text weiter an', () => {
    const basis = { gallery: { detailViewType: 'book', facets: [{ metaKey: 'track', label: 'Track', type: 'string' }] } }
    const ok = chatConfigSchema.safeParse({ ...basis, antwortregelnVarianten: { einladung: VARIANTEN.einladung, intern: 'Nach {{facette:track}}.' } })
    expect(ok.success).toBe(true)
    if (ok.success) expect(ok.data.antwortregelnVarianten).toEqual({ einladung: VARIANTEN.einladung, intern: 'Nach {{facette:track}}.' })
    const kaputt = chatConfigSchema.safeParse({ ...basis, antwortregelnVarianten: { einladung: { text: '{{facette:nix}}', label: 'L' } } })
    expect(kaputt.success).toBe(false)
    if (!kaputt.success) expect(kaputt.error.issues[0].path).toEqual(['antwortregelnVarianten', 'einladung'])
  })
})

describe('Settings-Formular', () => {
  it('Record → Liste → Record erhaelt beide Formen; ohne Bezeichnung bleibt der Eintrag reiner Text', () => {
    const liste = variantenAlsListe({ einladung: VARIANTEN.einladung, intern: 'Nur fuer die Sektion.' })
    expect(liste).toEqual([
      { name: 'einladung', text: 'Ein Absatz je Sitzung.', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je passender Sitzung.' },
      { name: 'intern', text: 'Nur fuer die Sektion.', label: '', description: '' },
    ])
    expect(variantenAlsRecord(liste)).toEqual({ einladung: VARIANTEN.einladung, intern: 'Nur fuer die Sektion.' })
    expect(variantenAlsRecord([{ name: ' kurz ', text: 'Knapp.', label: ' Kurz ', description: '' }])).toEqual({ kurz: { text: 'Knapp.', label: 'Kurz' } })
  })

  it('Erklaerung ohne Bezeichnung steht als Fehler am Feld der Bezeichnung', () => {
    const schema = z.object({
      antwortregeln: z.string().optional(),
      antwortregelnVarianten: z.array(z.object({ name: z.string(), text: z.string(), label: z.string().optional(), description: z.string().optional() })).optional(),
    }).superRefine(pruefeAntwortregelnFormular)
    const r = schema.safeParse({ antwortregelnVarianten: [{ name: 'a', text: 'T', label: '', description: 'nur Erklaerung' }] })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].path).toEqual(['antwortregelnVarianten', 0, 'label'])
    expect(schema.safeParse({ antwortregelnVarianten: [{ name: 'a', text: 'T', label: 'L', description: 'D' }] }).success).toBe(true)
  })
})
