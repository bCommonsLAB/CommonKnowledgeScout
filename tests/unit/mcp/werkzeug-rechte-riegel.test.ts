/**
 * @fileoverview Riegel BR1 (Vorhaben 5): Jedes Werkzeug hat genau einen Eintrag
 * in `WERKZEUG_RECHTE`, und Stufe und Annotationen widersprechen sich nicht.
 *
 * Nach Art von `toolliste-drift.test.ts`: Ein neues Werkzeug ohne Eintrag
 * faellt hier auf, nicht erst, wenn die Weiche beim Registrieren wirft.
 *
 * Lesart von „readOnlyHint ⇔ lesen“ (Owner 20.12.2026): Es gibt lesende
 * Werkzeuge, die mehr als `lesen` verlangen (`speicher_pruefen`, `fragen_log`).
 * Deshalb: Stufe `lesen` ⇒ liest nur (Ausnahme: ausdruecklich benannte
 * Beitraege wie `frage_stellen`), und ein schreibendes Werkzeug hat nie `lesen`.
 */
import { describe, expect, it } from 'vitest'
import { GERAETE_WERKZEUGE } from '@/lib/mcp/geraete-werkzeuge'
import { mitGeraeteWeiche } from '@/lib/mcp/geraete-weiche'
import { registerKnowledgeScoutTools } from '@/lib/mcp/tools'
import { TOOL_NAMES } from '@/lib/mcp/tools-info'
import { LESEN_MIT_BEITRAG, WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'

describe('WERKZEUG_RECHTE deckt genau TOOL_NAMES', () => {
  it('jedes Werkzeug hat einen Eintrag, kein Eintrag ohne Werkzeug', () => {
    const soll = [...TOOL_NAMES].sort()
    const tabelle = [...WERKZEUG_RECHTE.keys()].sort()
    expect(soll.filter((n) => !WERKZEUG_RECHTE.has(n)), 'Werkzeug ohne Eintrag').toEqual([])
    expect(tabelle.filter((n) => !soll.includes(n as (typeof TOOL_NAMES)[number])), 'Eintrag ohne Werkzeug').toEqual([])
  })

  it('jedes Werkzeug auf GERAETE_WERKZEUGE ist an eine Library gebunden', () => {
    for (const name of GERAETE_WERKZEUGE) expect(WERKZEUG_RECHTE.get(name)?.stufe, name).not.toBe('person')
  })
})

describe('Stufe und Annotationen passen zusammen', () => {
  it('Stufe lesen ⇒ liest nur, ausser ausdruecklich benannte Beitraege', () => {
    const falsch = [...WERKZEUG_RECHTE].filter(([n, e]) => e.stufe === 'lesen' && !e.art.readOnlyHint && !LESEN_MIT_BEITRAG.has(n))
    expect(falsch.map(([n]) => n)).toEqual([])
  })

  it('ein Beitrag einer Zuhoerenden zerstoert nie etwas', () => {
    for (const name of LESEN_MIT_BEITRAG) {
      expect(WERKZEUG_RECHTE.get(name)?.stufe, name).toBe('lesen')
      expect(WERKZEUG_RECHTE.get(name)?.art.destructiveHint, name).toBe(false)
    }
  })

  it('was nur liest, ist nie destruktiv und immer idempotent', () => {
    for (const [name, e] of WERKZEUG_RECHTE) {
      if (!e.art.readOnlyHint) continue
      expect(e.art.destructiveHint, name).toBe(false)
      expect(e.art.idempotentHint, name).toBe(true)
    }
  })

  it('Netzabrufe tragen openWorldHint, sonst niemand', () => {
    const offen = [...WERKZEUG_RECHTE].filter(([, e]) => e.art.openWorldHint).map(([n]) => n).sort()
    expect(offen).toEqual(['datei_von_adresse_holen', 'playlist_erschliessen', 'seite_lesen', 'volltext_erschliessen', 'webseite_erschliessen'])
  })
})

describe('die Weiche setzt die Annotationen aus der Tabelle', () => {
  it('alle registrierten Werkzeuge tragen alle vier Hinweise, keine eigenen in den Werkzeug-Dateien', () => {
    const gesehen = new Map<string, unknown>()
    const attrappe = {
      registerTool: (name: string, konfig: { annotations?: unknown }) => {
        gesehen.set(name, konfig.annotations)
        return {}
      },
    }
    // Wirft, wenn eine Werkzeug-Datei eigene Annotationen setzt oder ein Eintrag fehlt.
    registerKnowledgeScoutTools(mitGeraeteWeiche(attrappe as never))
    expect([...gesehen.keys()].sort()).toEqual([...TOOL_NAMES].sort())
    for (const [name, annotationen] of gesehen) {
      expect(annotationen, name).toEqual(WERKZEUG_RECHTE.get(name)?.art)
      expect(Object.keys(annotationen as object).sort(), name).toEqual(['destructiveHint', 'idempotentHint', 'openWorldHint', 'readOnlyHint'])
    }
  })
})
