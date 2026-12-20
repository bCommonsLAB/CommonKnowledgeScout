/**
 * @fileoverview Katalog fuer „Mein Zugang“ (BR3): jeder Bereich mit seinen
 * Werkzeugen im Klartext, Titel aus den Werkzeugen selbst.
 */
import { describe, expect, it } from 'vitest'
import { bereichsKatalog } from '@/lib/mcp/bereichs-katalog'
import { TOOL_NAMES } from '@/lib/mcp/tools-info'
import { BEREICH_IDS } from '@/lib/mcp/werkzeug-bereiche'

describe('bereichsKatalog', () => {
  const katalog = bereichsKatalog()

  it('alle sieben Bereiche, jedes Werkzeug genau einmal, mit Titel', () => {
    expect(katalog.bereiche.map((b) => b.id)).toEqual([...BEREICH_IDS])
    const namen = katalog.bereiche.flatMap((b) => b.werkzeuge.map((w) => w.name))
    expect([...namen].sort()).toEqual([...TOOL_NAMES].sort())
    for (const b of katalog.bereiche) for (const w of b.werkzeuge) expect(w.titel.trim(), w.name).not.toBe('')
  })

  it('Saetze und Vorgabe kommen mit', () => {
    expect(katalog.vorgabe).toBe('redaktion')
    for (const b of katalog.bereiche) {
      expect(b.darf.length, b.id).toBeGreaterThan(10)
      expect(b.schlimmstenfalls.length, b.id).toBeGreaterThan(5)
    }
    expect(katalog.bereiche.find((b) => b.id === 'nachschlagen')?.werkzeuge.every((w) => w.liestNur)).toBe(true)
  })
})
