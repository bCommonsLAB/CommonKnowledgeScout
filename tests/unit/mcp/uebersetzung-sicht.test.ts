/**
 * @fileoverview Sicht und Eingaben von `uebersetzung_lesen` / `uebersetzung_korrigieren` (29.11.2026).
 *
 * Die Werkzeuge sind Huellen um den Dienst des Reiters „Uebersetzungen". Geprueft wird, was
 * die Bruecke selbst entscheidet: Uebersicht ohne Zeilen, Filter nach Stand, Kuerzung mit
 * Kennzeichnung, Kennung einer Zeile → Ziel — und dass Unbekanntes ein Fehler ist.
 */

import { describe, it, expect } from 'vitest'
import { AKTION_NACH_MUTATION, uebersetzungsSicht, zielAusZeile } from '@/lib/mcp/uebersetzung-sicht'
import type { DocTranslationsState, TranslationRow } from '@/lib/doc-translations/types'

function row(over: Partial<TranslationRow> & Pick<TranslationRow, 'id' | 'status'>): TranslationRow {
  return { kind: 'field', fieldKey: 'title', label: 'Titel', original: 'Hallo', translation: 'Ciao', machine: null, ...over }
}

const STATE: DocTranslationsState = {
  exists: true,
  sourceLocale: 'de',
  viewType: 'website',
  canEdit: true,
  locales: [
    {
      locale: 'it',
      jobStatus: 'done',
      rows: [
        row({ id: 'field:title', status: 'machine' }),
        row({ id: 'section:0', kind: 'section', fieldKey: 'markdown', sectionIndex: 0, status: 'manual', translation: 'Corretto', machine: 'Sbagliato', manual: { by: 'a@b.c', at: '2026-11-29T10:00:00.000Z' } }),
        row({ id: 'section:1', kind: 'section', fieldKey: 'markdown', sectionIndex: 1, status: 'outdated', original: 'x'.repeat(300) }),
      ],
      counts: { machine: 1, manual: 1, outdated: 1, missing: 0 },
      orphans: [{ index: 4, value: 'alt', by: 'a@b.c', at: '2026-11-01T00:00:00.000Z' }],
    },
    { locale: 'en', jobStatus: 'missing', rows: [], counts: { machine: 0, manual: 0, outdated: 0, missing: 0 }, orphans: [] },
  ],
}

interface SprachSicht {
  sprache: string
  zaehler: Record<string, number>
  verwaist: Array<{ zeile: string }>
  zeilen?: Array<Record<string, unknown>>
  zeilenGesamt?: number
}
const sprachen = (sicht: Record<string, unknown>) => sicht.sprachen as SprachSicht[]

describe('uebersetzungsSicht', () => {
  it('ohne Sprache: Uebersicht aller Sprachen mit Zaehlern, ohne Zeilen', () => {
    const sicht = uebersetzungsSicht(STATE, {})
    expect(sprachen(sicht).map((s) => s.sprache)).toEqual(['it', 'en'])
    expect(sprachen(sicht)[0].zaehler).toEqual({ maschinell: 1, von_hand: 1, ueberholt: 1, fehlt: 0 })
    expect(sprachen(sicht)[0].zeilen).toBeUndefined()
    expect(sprachen(sicht)[0].verwaist[0].zeile).toBe('orphan:4')
    expect(sicht.hinweis).toMatch(/sprache/)
  })

  it('mit Sprache: Zeilen mit Stand; die maschinelle Fassung nur an korrigierten Zeilen', () => {
    const it_ = sprachen(uebersetzungsSicht(STATE, { sprache: 'it' }))[0]
    expect(it_.zeilenGesamt).toBe(3)
    expect(it_.zeilen?.map((z) => z.stand)).toEqual(['maschinell', 'von_hand', 'ueberholt'])
    expect(it_.zeilen?.[0]).not.toHaveProperty('maschinell')
    expect(it_.zeilen?.[1]).toMatchObject({ zeile: 'section:0', art: 'abschnitt', uebersetzung: 'Corretto', maschinell: 'Sbagliato', vonHand: { von: 'a@b.c' } })
  })

  it('filtert nach Stand und nach einer Zeile', () => {
    expect(sprachen(uebersetzungsSicht(STATE, { sprache: 'it', stand: ['ueberholt', 'fehlt'] }))[0].zeilen?.map((z) => z.zeile)).toEqual(['section:1'])
    expect(sprachen(uebersetzungsSicht(STATE, { sprache: 'it', zeile: 'field:title' }))[0].zeilen).toHaveLength(1)
  })

  it('kuerzt lange Texte und sagt es samt voller Laenge', () => {
    const zeile = sprachen(uebersetzungsSicht(STATE, { sprache: 'it', zeile: 'section:1', maxZeichen: 100 }))[0].zeilen?.[0]
    expect((zeile?.original as string).length).toBe(100)
    expect(zeile).toMatchObject({ gekuerzt: true, zeichen: { original: 300 } })
  })

  it('Unbekanntes ist ein Fehler, kein leeres Ergebnis', () => {
    expect(() => uebersetzungsSicht({ ...STATE, exists: false }, {})).toThrow(/dokument_publizieren/)
    expect(() => uebersetzungsSicht(STATE, { sprache: 'fr' })).toThrow(/nicht vorgesehen.*it, en/)
    expect(() => uebersetzungsSicht(STATE, { sprache: 'it', stand: ['kaputt'] })).toThrow(/Unbekannter Stand/)
    expect(() => uebersetzungsSicht(STATE, { sprache: 'it', zeile: 'field:gibtsnicht' })).toThrow(/gibt es in „it" nicht/)
  })
})

describe('zielAusZeile', () => {
  it('uebersetzt die Kennungen aus uebersetzung_lesen', () => {
    expect(zielAusZeile('field:title')).toEqual({ kind: 'field', fieldKey: 'title' })
    expect(zielAusZeile('section:3')).toEqual({ kind: 'section', index: 3 })
    expect(zielAusZeile('orphan:0')).toEqual({ kind: 'orphan', index: 0 })
  })

  it('wirft bei allem anderen', () => {
    for (const falsch of ['title', 'field:', 'section:x', 'section:-1', 'absatz:2']) {
      expect(() => zielAusZeile(falsch)).toThrow(/Ungueltige Zeile/)
    }
  })
})

describe('AKTION_NACH_MUTATION', () => {
  it('kennt die drei Aktionen an einer Zeile; neu_uebersetzen laeuft ueber den Job', () => {
    expect(AKTION_NACH_MUTATION).toEqual({ korrigieren: 'save', verwerfen: 'discard', behalten: 'keep' })
  })
})
