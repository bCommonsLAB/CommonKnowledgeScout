/**
 * @fileoverview Riegel BR2 (Vorhaben 5): Jedes Werkzeug hat genau einen
 * Aufgabenbereich, ein lesender Bereich enthaelt nur Lesendes, und das Recht
 * eines Werkzeugs liegt nie ueber der Rolle seines Bereichs.
 */
import { describe, expect, it } from 'vitest'
import { TOOL_NAMES } from '@/lib/mcp/tools-info'
import {
  BEREICHE, BEREICH_IDS, VORGABE_ZUSCHNITT, ZUSCHNITTE, normalisiereBereiche, zuschnitt, zuschnittFuer,
} from '@/lib/mcp/werkzeug-bereiche'
import { LESEN_MIT_BEITRAG, WERKZEUG_RECHTE, type WerkzeugStufe } from '@/lib/mcp/werkzeug-rechte'

const RANG: Record<WerkzeugStufe, number> = { person: 0, lesen: 1, mitgestalten: 2, einrichten: 3, owner: 4 }

describe('jedes Werkzeug genau ein Bereich', () => {
  it('jedes Werkzeug aus TOOL_NAMES hat einen gueltigen Bereich', () => {
    for (const name of TOOL_NAMES) expect(BEREICH_IDS, name).toContain(WERKZEUG_RECHTE.get(name)?.bereich)
  })

  it('jeder Bereich hat Text und mindestens ein Werkzeug', () => {
    expect(BEREICHE.map((b) => b.id)).toEqual([...BEREICH_IDS])
    for (const id of BEREICH_IDS) {
      expect([...WERKZEUG_RECHTE.values()].some((e) => e.bereich === id), id).toBe(true)
    }
  })
})

describe('Bereich und Recht passen zusammen', () => {
  it('ein Bereich mit Rolle lesen enthaelt nur lesende Werkzeuge, ausser benannten Beitraegen', () => {
    // Ausnahme LESEN_MIT_BEITRAG (Owner 20.12.2026): frage_stellen liegt in Nachschlagen,
    // „Zuhoeren heisst auch nachfragen“ — es schreibt nur einen Eintrag ins Fragen-Log, wie der Story-Modus.
    const lesend = new Set(BEREICHE.filter((b) => b.rolle === 'lesen').map((b) => b.id))
    const falsch = [...WERKZEUG_RECHTE]
      .filter(([n, e]) => lesend.has(e.bereich) && !e.art.readOnlyHint && !LESEN_MIT_BEITRAG.has(n))
      .map(([n]) => n)
    expect(falsch).toEqual([])
    expect(WERKZEUG_RECHTE.get('frage_stellen')?.bereich).toBe('nachschlagen')
  })

  it('das Recht eines Werkzeugs liegt nie ueber der Rolle seines Bereichs', () => {
    const rolle = new Map(BEREICHE.map((b) => [b.id, b.rolle]))
    const falsch = [...WERKZEUG_RECHTE]
      .filter(([, e]) => RANG[e.stufe] > RANG[rolle.get(e.bereich) ?? 'person'])
      .map(([n, e]) => `${n}: ${e.stufe} > ${e.bereich}`)
    expect(falsch).toEqual([])
  })

  it('Unumkehrbares im Bereich Nachschlagen gibt es nicht; Archivpflege-Werkzeuge liegen in Archivpflege', async () => {
    const { ARCHIVPFLEGE_WERKZEUGE } = await import('@/lib/mcp/archivpflege')
    for (const name of ARCHIVPFLEGE_WERKZEUGE) expect(WERKZEUG_RECHTE.get(name)?.bereich, name).toBe('archivpflege')
    const archivFremd = [...WERKZEUG_RECHTE].filter(([n, e]) => e.bereich === 'archivpflege'
      && !(ARCHIVPFLEGE_WERKZEUGE as readonly string[]).includes(n))
    expect(archivFremd.map(([n]) => n)).toEqual([])
  })
})

describe('Zuschnitte', () => {
  it('jeder Zuschnitt ist eine gueltige Auswahl, „Alles“ hat alle Bereiche', () => {
    for (const z of ZUSCHNITTE) expect(normalisiereBereiche([...z.bereiche]), z.id).toEqual([...z.bereiche])
    expect(zuschnitt('alles').bereiche).toEqual(BEREICH_IDS)
  })

  it('Vorgabe ist Redaktion; Entfernen nur in „Alles“ (E4, E2, Owner 20.12.)', () => {
    expect(VORGABE_ZUSCHNITT).toBe('redaktion')
    for (const z of ZUSCHNITTE) expect(z.bereiche.includes('entfernen'), z.id).toBe(z.id === 'alles')
  })

  it('Redaktion traegt Schulung Tag 1, Schritt 6 (Startseite im Wir-Raum)', () => {
    const redaktion = new Set(zuschnitt('redaktion').bereiche)
    for (const name of ['datei_anlegen', 'ordner_anlegen', 'bild_veroeffentlichen', 'bilder_auflisten', 'seite_pruefen', 'dokument_publizieren', 'dokument_felder_setzen']) {
      expect(redaktion.has(WERKZEUG_RECHTE.get(name)!.bereich), name).toBe(true)
    }
  })

  it('zuschnittFuer erkennt Zuschnitte unabhaengig von der Reihenfolge', () => {
    expect(zuschnittFuer(['veroeffentlichen', 'nachschlagen', 'ordnen', 'aufnehmen'])).toBe('redaktion')
    expect(zuschnittFuer(['nachschlagen', 'entfernen'])).toBeNull()
  })
})

describe('normalisiereBereiche wirft statt zu raten', () => {
  it.each([
    [undefined, 'Bereiche fehlen'],
    [[], 'Bereiche fehlen'],
    [['nachschlagen', 'zaubern'], 'Unbekannte Bereiche: zaubern'],
    [['aufnehmen'], 'Pflicht'],
  ])('%j', (wert, meldung) => {
    expect(() => normalisiereBereiche(wert)).toThrow(meldung)
  })

  it('ordnet und entdoppelt', () => {
    expect(normalisiereBereiche(['ordnen', 'nachschlagen', 'ordnen'])).toEqual(['nachschlagen', 'ordnen'])
  })
})
