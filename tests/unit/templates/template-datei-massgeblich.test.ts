/**
 * ADR 0015, Stufe 1: Die Datei unter templates/ ist die Wahrheit einer
 * Vorlage, die Datenbank ist abgeleitet. Schreibweg (Datei zuerst),
 * Abgleich und Bestands-Schritte gegen einen Speicher im Arbeitsspeicher.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TemplateDocument } from '@/lib/templates/template-types'

const db = new Map<string, TemplateDocument>()
/** Uhr der Datenbank — Tests stellen sie, um „juenger/aelter" zu erzeugen. */
let dbJetzt = new Date('2026-06-01T00:00:00.000Z')

vi.mock('@/lib/repositories/template-repo', () => ({
  TemplateRepository: {
    findByLibraryId: vi.fn(async (libraryId: string) => [...db.values()].filter((d) => d.libraryId === libraryId)),
    findById: vi.fn(async (id: string, libraryId: string) => db.get(`${libraryId}:${id.includes(':') ? id.split(':')[1] : id}`) ?? null),
    create: vi.fn(async (doc: Omit<TemplateDocument, '_id' | 'createdAt' | 'updatedAt' | 'version'>) => {
      const voll = { ...doc, _id: `${doc.libraryId}:${doc.name}`, createdAt: dbJetzt, updatedAt: dbJetzt, version: 1 } as TemplateDocument
      db.set(voll._id, voll)
      return voll
    }),
    update: vi.fn(async (id: string, libraryId: string, updates: Partial<TemplateDocument>) => {
      const alt = db.get(`${libraryId}:${id}`)
      if (!alt) return null
      const neu = { ...alt, ...updates, updatedAt: dbJetzt } as TemplateDocument
      db.set(neu._id, neu)
      return neu
    }),
    delete: vi.fn(async (id: string, libraryId: string) => db.delete(`${libraryId}:${id}`)),
  },
}))

import { leseVorlagenText, vergleicheVorlage } from '@/lib/templates/template-abgleich'
import { exportiereVorlagen, pruefeVorlagen, zieheVorlagenNach } from '@/lib/templates/template-bestand'
import { vorlagenDateiName } from '@/lib/templates/template-datei'
import { VorlagenDateiKonflikt, aendereVorlage, legeVorlageAn, loescheVorlage } from '@/lib/templates/template-schreibweg'
import { TemplateIntegrityError } from '@/lib/templates/template-integrity'
import { speicherDouble } from '../library/speicher-double'

const LIB = 'lib-1'
const WER = 'owner@example.org'
const text = (zusatz = 'Drei Saetze'): string => `---
title: {{title|Titel}}
date: {{date|Datum}}
authors: {{authors|Autoren}}
language: {{language|Sprache}}
source: {{source|Quelle}}
tags: {{tags|Schlagworte}}
detailViewType: book
---

## Zusammenfassung
{{summary|${zusatz}}}

--- systemprompt
Fasse zusammen.`

const inhalt = (name: string, zusatz?: string) => ({ name, ...leseVorlagenText(text(zusatz), name) })
const pfad = (name: string): string => `templates/${name}.md`

beforeEach(() => {
  db.clear()
  dbJetzt = new Date('2026-06-01T00:00:00.000Z')
})

describe('Schreibweg: erst die Datei, dann die Datenbank', () => {
  it('legt Datei und Datenbank-Eintrag an; danach sind beide gleich', async () => {
    const speicher = speicherDouble()
    await legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: inhalt('session-de') })
    expect(speicher.pfade()).toEqual([pfad('session-de')])
    expect(db.has(`${LIB}:session-de`)).toBe(true)
    expect((await pruefeVorlagen({ provider: speicher, libraryId: LIB, userEmail: WER })).zeilen).toMatchObject([{ name: 'session-de', stand: 'gleich' }])
  })

  it('schreibt nichts in die Datenbank, wenn die Datei nicht geschrieben werden kann', async () => {
    const speicher = speicherDouble()
    speicher.scheitereBeimSchreiben = 'Speicher nicht verbunden'
    await expect(legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: inhalt('session-de') })).rejects.toThrow('Speicher nicht verbunden')
    expect(db.size).toBe(0)
  })

  it('prueft den Contract vor dem ersten Schreiben', async () => {
    const speicher = speicherDouble()
    const ohneTyp = { ...inhalt('kaputt'), metadata: { fields: [], rawFrontmatter: '' } }
    await expect(legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: ohneTyp })).rejects.toThrow(TemplateIntegrityError)
    expect(speicher.pfade()).toEqual([])
    expect(db.size).toBe(0)
  })

  it('aendert Datei und Datenbank; eine aeltere Bestands-Datei wird ersetzt', async () => {
    const speicher = speicherDouble()
    db.set(`${LIB}:alt`, { ...inhalt('alt', 'Stand Datenbank'), _id: `${LIB}:alt`, libraryId: LIB, user: WER, createdAt: dbJetzt, updatedAt: dbJetzt, version: 1 } as TemplateDocument)
    speicher.lege(pfad('alt'), text('Stand Datei, aelter'), new Date('2026-01-01T00:00:00.000Z'))
    await aendereVorlage({ provider: speicher, templateId: 'alt', libraryId: LIB, userEmail: WER, updates: { systemprompt: 'Neu.' } })
    expect(speicher.text(pfad('alt'))).toContain('Neu.')
    expect(speicher.text(pfad('alt'))).toContain('Stand Datenbank')
    expect(db.get(`${LIB}:alt`)?.systemprompt).toBe('Neu.')
  })

  it('ersetzt keine Datei, die ausserhalb geaendert und nicht nachgezogen wurde', async () => {
    const speicher = speicherDouble()
    await legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: inhalt('session-de') })
    speicher.lege(pfad('session-de'), text('im Ordner geaendert'), new Date('2026-07-01T00:00:00.000Z'))
    await expect(aendereVorlage({ provider: speicher, templateId: 'session-de', libraryId: LIB, userEmail: WER, updates: { systemprompt: 'Neu.' } }))
      .rejects.toThrow(VorlagenDateiKonflikt)
    expect(speicher.text(pfad('session-de'))).toContain('im Ordner geaendert')
    expect(db.get(`${LIB}:session-de`)?.systemprompt).toBe('Fasse zusammen.')
  })

  it('legt keine Vorlage ueber eine fremde Datei gleichen Namens', async () => {
    const speicher = speicherDouble()
    speicher.lege(pfad('session-de'), text('liegt schon im Ordner'))
    await expect(legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: inhalt('session-de') })).rejects.toThrow(VorlagenDateiKonflikt)
    expect(db.size).toBe(0)
  })

  it('loescht Datei und Datenbank-Eintrag', async () => {
    const speicher = speicherDouble()
    await legeVorlageAn({ provider: speicher, libraryId: LIB, userEmail: WER, inhalt: inhalt('session-de') })
    expect(await loescheVorlage({ provider: speicher, templateId: 'session-de', libraryId: LIB, userEmail: WER })).toBe(true)
    expect(speicher.pfade()).toEqual([])
    expect(db.size).toBe(0)
  })

  it('weist Namen ab, die kein Speicher als Datei ablegt', () => {
    expect(() => vorlagenDateiName('a/b')).toThrow(/nicht als Datei ablegen/)
    expect(() => vorlagenDateiName(' rand')).toThrow()
    expect(vorlagenDateiName('session-de')).toBe('session-de.md')
  })
})

describe('Bestand: pruefen, exportieren, nachziehen', () => {
  function bestand(name: string, zusatz: string): void {
    db.set(`${LIB}:${name}`, { ...inhalt(name, zusatz), _id: `${LIB}:${name}`, libraryId: LIB, user: WER, createdAt: dbJetzt, updatedAt: dbJetzt, version: 1 } as TemplateDocument)
  }

  it('benennt jeden Fall und zaehlt Flow-Entitaeten ohne Datei', async () => {
    const speicher = speicherDouble()
    bestand('nur-db', 'a')
    bestand('db-neuer', 'Datenbank')
    bestand('datei-neuer', 'Datenbank')
    db.set(`${LIB}:flow`, { ...inhalt('flow'), _id: `${LIB}:flow`, libraryId: LIB, kind: 'wizard' } as TemplateDocument)
    speicher.lege(pfad('db-neuer'), text('Datei'), new Date('2026-01-01T00:00:00.000Z'))
    speicher.lege(pfad('datei-neuer'), text('Datei'), new Date('2026-09-01T00:00:00.000Z'))
    speicher.lege(pfad('nur-datei'), text('Datei'))
    const { zeilen, flowEntitaetenOhneDatei } = await pruefeVorlagen({ provider: speicher, libraryId: LIB, userEmail: WER })
    expect(Object.fromEntries(zeilen.map((z) => [z.name, z.stand]))).toEqual({
      'datei-neuer': 'datei-neuer', 'db-neuer': 'datenbank-neuer', 'nur-datei': 'nur-datei', 'nur-db': 'datei-fehlt',
    })
    expect(flowEntitaetenOhneDatei).toBe(1)
  })

  it('Export schreibt Fehlendes und Aelteres, laesst eine juengere Datei stehen', async () => {
    const speicher = speicherDouble()
    bestand('nur-db', 'a')
    bestand('datei-neuer', 'Datenbank')
    speicher.lege(pfad('datei-neuer'), text('Datei'), new Date('2026-09-01T00:00:00.000Z'))
    const zeilen = await exportiereVorlagen({ provider: speicher, libraryId: LIB, userEmail: WER })
    expect(Object.fromEntries(zeilen.map((z) => [z.name, z.aktion]))).toEqual({ 'datei-neuer': 'uebersprungen', 'nur-db': 'geschrieben' })
    expect(speicher.text(pfad('datei-neuer'))).toContain('Datei')
    const erzwungen = await exportiereVorlagen({ provider: speicher, libraryId: LIB, userEmail: WER, ueberschreiben: true, namen: ['datei-neuer'] })
    expect(erzwungen).toMatchObject([{ name: 'datei-neuer', aktion: 'geschrieben' }])
    expect(speicher.text(pfad('datei-neuer'))).toContain('Datenbank')
  })

  it('Nachziehen uebernimmt neue und juengere Dateien, loescht nichts und ueberschreibt keinen juengeren Bestand', async () => {
    const speicher = speicherDouble()
    bestand('nur-db', 'a')
    bestand('db-neuer', 'Datenbank')
    bestand('datei-neuer', 'Datenbank')
    speicher.lege(pfad('db-neuer'), text('Datei'), new Date('2026-01-01T00:00:00.000Z'))
    speicher.lege(pfad('datei-neuer'), text('Datei juenger'), new Date('2026-09-01T00:00:00.000Z'))
    speicher.lege(pfad('nur-datei'), text('Datei neu'))
    dbJetzt = new Date('2026-10-01T00:00:00.000Z')
    const zeilen = await zieheVorlagenNach({ provider: speicher, libraryId: LIB, userEmail: WER })
    expect(Object.fromEntries(zeilen.map((z) => [z.name, z.aktion]))).toEqual({
      'datei-neuer': 'aktualisiert', 'db-neuer': 'uebersprungen', 'nur-datei': 'angelegt', 'nur-db': 'uebersprungen',
    })
    expect(db.get(`${LIB}:datei-neuer`)?.markdownBody).toContain('Datei juenger')
    expect(db.get(`${LIB}:db-neuer`)?.markdownBody).toContain('Datenbank')
    expect(db.has(`${LIB}:nur-db`)).toBe(true)
    const danach = await pruefeVorlagen({ provider: speicher, libraryId: LIB, userEmail: WER, namen: ['datei-neuer', 'nur-datei'] })
    expect(danach.zeilen.map((z) => z.stand)).toEqual(['gleich', 'gleich'])
  })

  it('Nachziehen meldet eine nicht lesbare Datei als Fehler der Zeile', async () => {
    const speicher = speicherDouble()
    speicher.lege(pfad('ohne-typ'), '---\ntitle: {{title|Titel}}\n---\n\nText')
    const zeilen = await zieheVorlagenNach({ provider: speicher, libraryId: LIB, userEmail: WER })
    expect(zeilen).toMatchObject([{ name: 'ohne-typ', aktion: 'fehler' }])
    expect(db.size).toBe(0)
  })

  it('weist unbekannte Namen ab, statt nichts zu tun', async () => {
    await expect(pruefeVorlagen({ provider: speicherDouble(), libraryId: LIB, userEmail: WER, namen: ['gibt-es-nicht'] })).rejects.toThrow(/gibt-es-nicht/)
  })

  it('vergleicheVorlage: ohne Zeitpunkt entscheidet niemand still', () => {
    const vorlage = { ...inhalt('x', 'Datenbank'), _id: 'l:x', libraryId: 'l', updatedAt: new Date() } as TemplateDocument
    expect(vergleicheVorlage({ name: 'x', datei: { text: text('Datei'), geaendertAm: null }, vorlage }).stand).toBe('zeit-unbekannt')
  })
})
