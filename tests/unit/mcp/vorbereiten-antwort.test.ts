/**
 * Antwort von transformation_vorbereiten (Weg B): Weg und Vorlage, beim Buch
 * Verzeichnis und Anweisungen; mit verzeichnis der Plan; mit seiten der Wortlaut.
 */
import { describe, expect, it } from 'vitest'
import { baueVorbereitung } from '@/lib/mcp/vorbereiten-antwort'
import type { VorlegeGrundlage } from '@/lib/mcp/vorlegen-grundlage'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from '../external-jobs/buch/buch-fixture'

const BUCH = '---\nchapters_from_source: true\nchapters_window_chars: 10000\ntitle: {{title|Titel}}\nchapters: {{chapters|Kapitel}}\n---\n\n{{bodyResponse|Text}}'
const LANGES_BUCH = BUCH_TRANSKRIPT.replace(/(--- Seite 7 ---\n)/, `$1${'Langer Text. '.repeat(500)}`).replace(/(--- Seite 12 ---\n)/, `$1${'Langer Text. '.repeat(500)}`)

function grundlage(vorlage: string, transkript: string): VorlegeGrundlage {
  return { source: { itemId: 's1', parentId: 'p1', name: 'buch.pdf' }, transkript, transkriptFingerabdruck: 'abc', vorlageName: 'buch-vorlage', vorlage, korrekturhinweis: null }
}

describe('baueVorbereitung', () => {
  it('ein Aufruf: Vorlage und Felder, kein Verzeichnis', () => {
    const r = baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), {})
    expect(r).toMatchObject({ weg: 'ein_aufruf', vorlage: 'buch-vorlage', felder: ['title', 'chapters', 'bodyResponse'], vorlageInhalt: BUCH })
    expect(r.transkript).toEqual({ zeichen: BUCH_TRANSKRIPT.length, seiten: 13, fingerabdruck: 'abc' })
    expect(r.wegGrund).toMatch(/passt in ein Fenster/)
    expect(r).not.toHaveProperty('verzeichnis')
  })

  it('ein Aufruf einer Buch-Vorlage: Die Durchsicht der Kapitel gehört dazu', () => {
    const r = baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), {})
    const anweisungen = r.anweisungen as Record<string, string>
    expect(Object.keys(anweisungen)).toEqual(['pruefung'])
    expect(anweisungen.pruefung).toContain('auffaelligkeiten:')
    expect(r.naechsterSchritt).toMatch(/Kapitel ohne Zusammenfassung nimmt der Server nicht in die Gliederung auf/)
  })

  it('erster Aufruf nennt die Spiegel-Datei des Transkripts und die Wortlaut-Regel', () => {
    const datei = { vorhanden: true, pfad: 'Ordner/_buch.pdf/buch.md', stand: 'gleich' as const, hinweis: null }
    const r = baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), {}, datei)
    expect((r.transkript as { datei: unknown }).datei).toEqual(datei)
    expect(r.naechsterSchritt).toMatch(/transkript\.datei\.pfad/)
    expect(r.naechsterSchritt).toMatch(/den Anwender fragen/)
    expect(baueVorbereitung(grundlage(BUCH, LANGES_BUCH), {}, datei).naechsterSchritt).toMatch(/NICHT still ausweichen/)
  })

  it('Buch, erster Aufruf: Verzeichnistext, Anweisungen, Vorlage ohne chapters', () => {
    const r = baueVorbereitung(grundlage(BUCH, LANGES_BUCH), {})
    expect(r).toMatchObject({ weg: 'buch', felder: ['title', 'bodyResponse'], fensterZeichen: 10_000 })
    expect(r.verzeichnis).toMatchObject({ vonSeite: 3, bisSeite: 4 })
    expect((r.verzeichnis as { text: string }).text).toContain('KAPITEL I – BEGRÜNDEN')
    expect(Object.keys(r.anweisungen as object)).toEqual(['geruest', 'fenster', 'teile', 'pruefung'])
    expect(r.vorlageInhalt).not.toMatch(/^chapters:/m)
  })

  it('Buch, zweiter Aufruf: Geruest mit Schluesseln und Plan, ohne Vorlagentext', () => {
    const r = baueVorbereitung(grundlage(BUCH, LANGES_BUCH), { verzeichnis: VERZEICHNIS_ANTWORT })
    const geruest = r.geruest as Array<{ title: string; schluessel: string; vonSeite: number }>
    // Auch das Sachregister hat einen Schluessel: Ob es Inhalt hat, entscheidet der Agent am Wortlaut.
    expect(geruest.map((e) => e.schluessel)).toEqual(['k1', 'k2', 't3', 'k4', 'k5', 't6', 't7', 'k8', 'k9', 'k10'])
    expect(geruest[0]).toMatchObject({ title: 'Vorwort', vonSeite: 5 })
    expect(geruest[0]).not.toHaveProperty('art')
    expect((r.plan as { erwartet: string[] }).erwartet).toEqual(['k1', 'k2', 'k4', 'k5', 'k8', 'k9', 'k10', 't3', 't6', 't7'])
    expect((r.regeln as { stuecke: string }).stuecke).toMatch(/"inhalt": false/)
    expect(r.antwortForm).toMatch(/"inhalt": false/)
    expect(r).not.toHaveProperty('vorlageInhalt')
    expect(r.befunde).toEqual([])
  })

  it('seiten: Wortlaut mit Seitenmarkern; Grenzen und Widersprueche sind Fehler', () => {
    const r = baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), { seiten: { von: 5, bis: 6 } })
    const seiten = r.seiten as { text: string; zeichen: number }
    expect(seiten.text.startsWith('--- Seite 5 ---\nVorwort')).toBe(true)
    expect(seiten.text).toContain('--- Seite 6 ---')
    expect(seiten.text).not.toContain('--- Seite 7 ---')
    expect(() => baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), { seiten: { von: 6, bis: 5 } })).toThrow(/liegt vor/)
    expect(() => baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), { seiten: { von: 40, bis: 41 } })).toThrow(/keine Seiten 40–41/)
    expect(() => baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), { seiten: { von: 1, bis: 2 }, verzeichnis: VERZEICHNIS_ANTWORT })).toThrow(/nicht beides/)
  })

  it('reicht den Korrekturhinweis des Anwenders als verbindlich weiter', () => {
    const ohne = baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), {})
    expect(ohne.korrekturhinweis).toBeNull()
    const mit = baueVorbereitung({ ...grundlage(BUCH, BUCH_TRANSKRIPT), korrekturhinweis: 'Jahr: 2015' }, {})
    expect(mit.korrekturhinweis).toMatchObject({ text: 'Jahr: 2015', gilt: expect.stringContaining('VERBINDLICH') })
  })

  it('verzeichnis ohne Buch-Ablauf ist ein Fehler', () => {
    expect(() => baueVorbereitung(grundlage(BUCH, BUCH_TRANSKRIPT), { verzeichnis: VERZEICHNIS_ANTWORT })).toThrow(/passt in ein Fenster.*verzeichnis gibt es hier nicht/)
  })
})
