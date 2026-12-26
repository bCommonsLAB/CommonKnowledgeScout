/**
 * Welle Z1: Felder an neuen Markdown-Dateien, Vermerk beim Schreiben,
 * Stempel am Twin und Felder am Index-Eintrag. Personen sind erfunden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  protokolliereAktion: vi.fn(async () => undefined), letzteLoeschung: vi.fn(async (): Promise<string | null> => null),
  owner: 'owner@example.org' as string | null,
}))
vi.mock('@/lib/db/umsetzung', () => ({ brauchtMongoForm: () => true, waehleUmsetzung: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: vi.fn(async () => new Map()), readTranscriptRecord: vi.fn() }))
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({
  protokolliereAktion: stub.protokolliereAktion, letzteLoeschung: stub.letzteLoeschung, ereignisLeser: () => async () => [],
}))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ findOwnerEmailForLibraryId: async () => stub.owner }) } }))

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { stampTwinCoreFrontmatter } from '@/lib/shadow-twin/twin-core-stamp'
import type { StorageItem } from '@/lib/storage/types'
import { mitUrheberImMarkdown, urheberDerHandlung } from '@/lib/urheberschaft/bestimmen'
import { schreibeMitUrheber, type SchreibAuftrag } from '@/lib/urheberschaft/dateien'
import { meldeEreignisse, mitEreignisSammlung } from '@/lib/urheberschaft/ereignisse-schreiben'
import type { StueckEreignis } from '@/lib/urheberschaft/ereignis'
import { hebeUrheberFelder, urheberFelderFuerIndex } from '@/lib/urheberschaft/felder'

const LIB = { id: 'lib-1', type: 'local' }
const ANNA = 'anna@example.org'
const urheber = { erstelltVon: ANNA, imNamenVon: 'owner@example.org' }

async function schreibe(name: string, text: string, extra: Partial<SchreibAuftrag> = {}): Promise<string> {
  let gespeichert = ''
  await schreibeMitUrheber({
    library: LIB, userEmail: 'Anna@Example.org', kanal: 'app', ordnerId: 'root', ersetzt: false, datei: new File([text], name),
    schreibe: async (d) => { gespeichert = await d.text(); return { id: `id-${name}` } as StorageItem },
    ...extra,
  })
  return gespeichert
}
const ereignisse = () => (stub.protokolliereAktion.mock.calls as unknown as Array<[{ ereignisse: StueckEreignis[] }]>).flatMap(([e]) => e.ereignisse)

beforeEach(() => { vi.clearAllMocks(); stub.owner = 'owner@example.org' })

describe('urheberDerHandlung', () => {
  it('im_namen_von nur bei geliehenem Zugang', async () => {
    expect(await urheberDerHandlung(LIB, 'Anna@Example.org')).toEqual(urheber)
    expect(await urheberDerHandlung(LIB, 'OWNER@example.org')).toEqual({ erstelltVon: 'owner@example.org', imNamenVon: null })
    expect(await urheberDerHandlung({ id: 'lib-1', type: 'helfer' }, ANNA)).toEqual({ erstelltVon: ANNA, imNamenVon: null })
  })
})

describe('mitUrheberImMarkdown', () => {
  it('fuegt zwei Zeilen ein und laesst den Rest Zeichen fuer Zeichen stehen', () => {
    const original = '---\ntags:\n  - a # Notiz\n---\n\n# Titel\n'
    const neu = mitUrheberImMarkdown(original, urheber)
    expect(parseFrontmatter(neu).meta).toMatchObject({ erstellt_von: ANNA, im_namen_von: 'owner@example.org' })
    expect(neu.replace(/^(erstellt_von|im_namen_von): .*\n/gm, '')).toBe(original)
  })
  it('ohne Frontmatter entsteht eines; eine Trennlinie am Anfang ist keines', () => {
    for (const text of ['# Titel\n', '---\nnur eine Linie\n']) {
      const neu = mitUrheberImMarkdown(text, urheber)
      expect(neu.endsWith(text)).toBe(true)
      expect(parseFrontmatter(neu).meta.erstellt_von).toBe(ANNA)
    }
  })
  it('eine schon genannte Person bleibt', () => {
    const text = '---\nerstellt_von: "bert@example.org"\n---\nx'
    expect(mitUrheberImMarkdown(text, urheber)).toBe(text)
  })
})

describe('schreibeMitUrheber', () => {
  it('neue Markdown-Datei traegt die Person, eine binaere bleibt unveraendert; beide stehen im Protokoll', async () => {
    expect(await schreibe('a.md', 'x')).toContain(`erstellt_von: "${ANNA}"`)
    expect(await schreibe('a.pdf', 'x')).toBe('x')
    expect(ereignisse().map((e) => [e.aktion, e.name])).toEqual([['hochgeladen', 'a.md'], ['hochgeladen', 'a.pdf']])
    expect(stub.protokolliereAktion).toHaveBeenCalledWith(expect.objectContaining({ akteur: ANNA, nurEreignis: true, kanal: 'app' }))
  })
  it('Ersetzen und Speichern nach Loeschen tragen niemanden als Ersteller ein', async () => {
    expect(await schreibe('a.md', 'x', { ersetzt: true })).toBe('x')
    stub.letzteLoeschung.mockResolvedValueOnce('id-alt')
    expect(await schreibe('b.md', 'x')).toBe('x')
    expect(ereignisse()).toMatchObject([{ aktion: 'ersetzt' }, { aktion: 'ersetzt', vorherigeSourceId: 'id-alt' }])
  })
  it('Twin-Ordner, fehlende Sitzung und gescheiterte Pruefung: nur schreiben, nichts behaupten', async () => {
    await schreibe('t.md', 'x', { pfad: 'A/_quelle.pdf/t.md' })
    await schreibe('t.md', 'x', { userEmail: null })
    expect(await schreibe('t.md', 'x', { ersetzt: async () => { throw new Error('Speicher antwortet nicht') } })).toBe('x')
    expect(stub.protokolliereAktion).not.toHaveBeenCalled()
  })
})

describe('meldeEreignisse', () => {
  it('innerhalb eines Bruecken-Werkzeugs haengt es an dessen Eintrag', async () => {
    const gesammelt: StueckEreignis[] = []
    await mitEreignisSammlung(gesammelt, () => meldeEreignisse({ libraryId: 'lib-1', userEmail: ANNA, kanal: 'app' }, [{ aktion: 'geloescht', sourceId: 'q' }]))
    expect(gesammelt).toHaveLength(1)
    expect(stub.protokolliereAktion).not.toHaveBeenCalled()
  })
})

describe('Stempel am Twin', () => {
  const ctx = { kind: 'transcript' as const, sourceFileName: 'a.pdf', targetLanguage: 'de', generatedBy: 'knowledgescout/pipeline' }
  it('setzt die Person neu, entfernt mitgebrachte Werte und laesst generated_by die Maschine', () => {
    const alt = '---\nerstellt_von: "bert@example.org"\nquelle_erstellt_von: "bert@example.org"\n---\nText'
    const { meta } = parseFrontmatter(stampTwinCoreFrontmatter(alt, { ...ctx, urheber: { ...urheber, quelleErstelltVon: null } }))
    expect(meta).toMatchObject({ erstellt_von: ANNA, im_namen_von: 'owner@example.org', generated_by: 'knowledgescout/pipeline' })
    expect(meta).not.toHaveProperty('quelle_erstellt_von')
  })
  it('ohne Angabe (Uebernahme) bleibt alles, wie es ist', () => {
    expect(parseFrontmatter(stampTwinCoreFrontmatter('---\nerstellt_von: "bert@example.org"\n---\nx', ctx)).meta.erstellt_von).toBe('bert@example.org')
  })
})

describe('Index-Eintrag', () => {
  it('Felder stehen oben, nie in docMetaJson; fehlende werden beim Ingest ausdruecklich geleert', () => {
    const doc = hebeUrheberFelder({ fileId: 'q', docMetaJson: { title: 'T', erstellt_von: ANNA, quelle_erstellt_von: ANNA } })
    expect(doc).toEqual({ fileId: 'q', erstellt_von: ANNA, quelle_erstellt_von: ANNA, docMetaJson: { title: 'T' } })
    expect(urheberFelderFuerIndex({ erstellt_von: ANNA })).toEqual({ erstellt_von: ANNA, im_namen_von: null, quelle_erstellt_von: null, urheber_nachgetragen: null })
  })
})
