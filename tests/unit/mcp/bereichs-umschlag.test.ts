/**
 * @fileoverview Bereichs-Umschlag BR2: Nur Werkzeuge der Bereiche des
 * Schluessels werden registriert; ohne Auswahl (Bestand) alle wie bisher.
 */
import { describe, expect, it } from 'vitest'
import { bereichsSchluessel, mitBereichen, wirksameBereiche } from '@/lib/mcp/bereichs-umschlag'
import { bereicheFuerInfo, sichtbareWerkzeuge } from '@/lib/mcp/bruecke-info-bereiche'
import { mitGeraeteWeiche } from '@/lib/mcp/geraete-weiche'
import { bereicheAusEintrag } from '@/lib/mcp/key-umfang'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { registerKnowledgeScoutTools } from '@/lib/mcp/tools'
import { TOOL_NAMES } from '@/lib/mcp/tools-info'
import { BEREICH_IDS, type BereichId } from '@/lib/mcp/werkzeug-bereiche'
import { LESEN_MIT_BEITRAG, WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'

function registriert(bereiche: readonly BereichId[]): string[] {
  const namen: string[] = []
  const attrappe = { registerTool: (name: string) => { namen.push(name); return {} } }
  registerKnowledgeScoutTools(mitBereichen(mitGeraeteWeiche(attrappe as never), bereiche))
  return namen
}

describe('mitBereichen', () => {
  it('nur Nachschlagen: nur lesende Werkzeuge (plus frage_stellen), bruecke_info dabei', () => {
    const namen = registriert(['nachschlagen'])
    expect(namen.length).toBeGreaterThan(25)
    expect(namen).toContain('bruecke_info')
    // Ausnahme (Owner 20.12.2026): frage_stellen schreibt nur ins Fragen-Log.
    expect(namen).toContain('frage_stellen')
    for (const name of namen.filter((n) => !LESEN_MIT_BEITRAG.has(n))) {
      expect(WERKZEUG_RECHTE.get(name)?.art.readOnlyHint, name).toBe(true)
    }
    expect(namen).not.toContain('datei_anlegen')
  })

  it('Bestand ohne Bereichsfeld: alle Werkzeuge wie heute', () => {
    expect(registriert(bereicheAusEintrag({})).sort()).toEqual([...TOOL_NAMES].sort())
  })

  it('Redaktion: Website-Seite anlegen und publizieren, aber nicht loeschen', () => {
    const namen = registriert(['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'])
    for (const name of ['datei_anlegen', 'bild_veroeffentlichen', 'seite_pruefen', 'dokument_publizieren']) expect(namen).toContain(name)
    for (const name of ['loeschen', 'quelle_verwerfen', 'dokument_depublizieren', 'konfiguration_setzen']) expect(namen).not.toContain(name)
  })
})

describe('wirksameBereiche und Cache-Schluessel', () => {
  it('Archivpflege nur mit Archiv-Library', () => {
    expect(wirksameBereiche(['nachschlagen', 'archivpflege'], false)).toEqual(['nachschlagen'])
    expect(wirksameBereiche(['archivpflege', 'nachschlagen'], true)).toEqual(['nachschlagen', 'archivpflege'])
  })

  it('gleiche Auswahl, gleicher Schluessel', () => {
    expect(bereichsSchluessel(['ordnen', 'nachschlagen'])).toBe(bereichsSchluessel(['nachschlagen', 'ordnen']))
    expect(bereichsSchluessel([...BEREICH_IDS])).not.toBe(bereichsSchluessel(['nachschlagen']))
  })
})

describe('bruecke_info meldet Bereiche', () => {
  it('ohne Kontext (Geraet): keine Auswahl, alle Werkzeuge', () => {
    expect(bereicheFuerInfo()).toMatchObject({ auswahl: 'keine' })
    expect(sichtbareWerkzeuge(TOOL_NAMES)).toHaveLength(TOOL_NAMES.length)
  })

  it('nennt fehlende Bereiche mit Grund und Werkzeugen', () => {
    const kontext = { amSchluessel: ['nachschlagen', 'archivpflege'] as BereichId[], aktiv: ['nachschlagen'] as BereichId[] }
    const info = runWithMcpUser('a@b.c', () => bereicheFuerInfo(), 'tuer.test', kontext) as {
      aktiv: { id: string }[]
      fehlend: { id: string; grund: string; werkzeuge: string[] }[]
    }
    expect(info.aktiv.map((b) => b.id)).toEqual(['nachschlagen'])
    const veroeffentlichen = info.fehlend.find((b) => b.id === 'veroeffentlichen')
    expect(veroeffentlichen?.grund).toContain('Kästchen „Veröffentlichen“')
    expect(veroeffentlichen?.werkzeuge).toContain('dokument_publizieren')
    expect(info.fehlend.find((b) => b.id === 'archivpflege')?.grund).toContain('keine Library mit Archivpflege')
    const sichtbar = runWithMcpUser('a@b.c', () => sichtbareWerkzeuge(TOOL_NAMES), 'tuer.test', kontext)
    expect(sichtbar).not.toContain('dokument_publizieren')
    expect(sichtbar).toContain('datei_lesen')
  })
})

describe('bereicheAusEintrag', () => {
  it('kaputtes Feld wirft, statt still alle Bereiche zu geben', () => {
    expect(() => bereicheAusEintrag({ bereiche: ['zaubern'] })).toThrow('Unbekannte Bereiche')
    expect(bereicheAusEintrag({ bereiche: ['ordnen', 'nachschlagen'] })).toEqual(['nachschlagen', 'ordnen'])
  })
})
