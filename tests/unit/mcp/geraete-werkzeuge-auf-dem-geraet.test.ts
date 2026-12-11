/**
 * Welle H6, B4/B5: Jedes Werkzeug auf GERAETE_WERKZEUGE traegt auf dem
 * Geraet. Ausgefuehrt wird wie im Abholer: In-Memory-MCP mit den echten
 * Werkzeugen, als lokaler Besitzer, gegen einen echten Ordner einer
 * Buero-Library mit bestandener Kennungspruefung (Verbindungsdatei wie in
 * `helfer-ordner.test.ts`). Gestummelt: der Library-Dienst (Steckbrief wie
 * von der Web-Instanz) und das Netz.
 */
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const STECKBRIEF = { id: 'buero', label: 'Büro', type: 'helfer', path: '', isEnabled: true, config: {} }
const gefragtAls = vi.hoisted(() => [] as string[])

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getUserLibraries: async () => [],
      getLibraryById: async (id: string) => (id === 'buero' ? STECKBRIEF : null),
      getLibrary: async (email: string, id: string) => {
        gefragtAls.push(email)
        return id === 'buero' ? STECKBRIEF : null
      },
    }),
  },
}))

import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { GERAETE_WERKZEUGE } from '@/lib/mcp/geraete-werkzeuge'
import { fuehreAuftragAus, werkzeugClientVergessen } from '@/lib/verbindung/bruecken-ausfuehrung'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'

let ordner: string

function gemerkt(pruefung: 'gleich' | 'abweichend', pfad: string): GemerkteLibrary {
  return {
    id: 'buero', label: 'Büro', rolle: 'co-creator', auchAufDiesemGeraet: false, steckbrief: STECKBRIEF,
    dateien: {
      pfad, gewaehltAm: '2026-12-11T09:00:00.000Z',
      pruefung: {
        pfad, am: '2026-12-11T09:01:00.000Z', ergebnis: pruefung, meldung: pruefung,
        zahlen: { stichprobe: 1, gleich: pruefung === 'gleich' ? 1 : 0, abweichend: pruefung === 'gleich' ? 0 : 1, fehlend: 0, ohnePfad: 0 },
      },
    },
  }
}

async function verbinden(libraries: GemerkteLibrary[]): Promise<void> {
  let inhalt: string | null = null
  const bruecke: GeraeteBruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  await schreibeVerbindung(bruecke, {
    fassung: 1, adresse: 'https://web.example.org', kennung: 'geraet-1', geraetName: 'Rechner',
    schluessel: `ksg_${'a'.repeat(64)}`, verbundenAm: '2026-12-08T10:00:00.000Z', libraries,
  })
  datenortWieNachNeustart()
}

function text(ergebnis: { content: Array<{ text?: string }> }): string {
  return ergebnis.content[0]?.text ?? ''
}

async function ausfuehren(werkzeug: string, argumente: Record<string, unknown>) {
  return fuehreAuftragAus({ auftragId: 'a1', libraryId: 'buero', werkzeug, argumente: { libraryId: 'buero', ...argumente } })
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz im Test') }))
  ordner = await mkdtemp(path.join(tmpdir(), 'geraet-werkzeuge-'))
  await mkdir(path.join(ordner, 'Vortraege'))
  await writeFile(path.join(ordner, 'Vortraege', 'notiz.md'), '# Titel\n\nInhalt der Notiz.\n')
  await writeFile(path.join(ordner, 'Vortraege', 'bild.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await verbinden([gemerkt('gleich', ordner)])
  werkzeugClientVergessen()
})

afterEach(async () => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await rm(ordner, { recursive: true, force: true })
})

/** Je Werkzeug der Liste: Argumente und was in der Antwort stehen muss. */
const FAELLE: Record<string, { argumente: Record<string, unknown>; erwartet: RegExp }> = {
  ordner_listen: { argumente: { pfad: 'Vortraege', limit: 10 }, erwartet: /notiz\.md[\s\S]*bild\.png|bild\.png[\s\S]*notiz\.md/ },
  pfad_aufloesen: { argumente: { pfad: 'Vortraege/notiz.md', erwartet: 'datei' }, erwartet: /"name": "notiz\.md"/ },
  stat: { argumente: { pfad: 'Vortraege/notiz.md' }, erwartet: /"typ": "datei"/ },
  datei_lesen: { argumente: { pfad: 'Vortraege/notiz.md' }, erwartet: /Inhalt der Notiz/ },
  datei_binaer_lesen: { argumente: { pfad: 'Vortraege/bild.png' }, erwartet: /iVBORw|base64/ },
  speicher_info: { argumente: {}, erwartet: /toolsetVersion|faehigkeiten|capabilities/i },
}

describe('jedes Werkzeug auf GERAETE_WERKZEUGE traegt auf dem Geraet', () => {
  it('jedes Werkzeug der Liste hat einen Fall', () => {
    expect([...GERAETE_WERKZEUGE].sort()).toEqual(Object.keys(FAELLE).sort())
  })

  for (const [werkzeug, fall] of Object.entries(FAELLE)) {
    it(`${werkzeug} liest im Ordner dieses Rechners`, async () => {
      const ergebnis = await ausfuehren(werkzeug, fall.argumente)
      expect(ergebnis.isError ?? false, text(ergebnis)).toBe(false)
      expect(text(ergebnis)).toMatch(fall.erwartet)
    })
  }

  it('handelt als lokaler Besitzer (die Web-Instanz setzt die Person des Schluessels ein)', async () => {
    gefragtAls.length = 0
    await ausfuehren('stat', { pfad: 'Vortraege/notiz.md' })
    expect(gefragtAls.length).toBeGreaterThan(0)
    expect(new Set(gefragtAls)).toEqual(new Set([LOCAL_OWNER_EMAIL]))
  })
})

describe('Abholer lehnt mit Klartext ab', () => {
  it('unbekannte Library', async () => {
    const ergebnis = await fuehreAuftragAus({ auftragId: 'a2', libraryId: 'fremd', werkzeug: 'ordner_listen', argumente: { libraryId: 'fremd', limit: 5 } })
    expect(ergebnis.isError).toBe(true)
    expect(text(ergebnis)).toMatch(/kennt die Library fremd aus keiner Verbindung/)
  })

  it('Ordner nicht geprueft (abweichend): gesperrt', async () => {
    await verbinden([gemerkt('abweichend', ordner)])
    const ergebnis = await ausfuehren('ordner_listen', { limit: 5 })
    expect(ergebnis.isError).toBe(true)
    expect(text(ergebnis)).toMatch(/gesperrt/)
  })

  it('Ordner fuer einen anderen Pfad geprueft: gesperrt', async () => {
    const g = gemerkt('gleich', ordner)
    await verbinden([{ ...g, dateien: { ...g.dateien!, pfad: path.join(ordner, 'Vortraege') } }])
    const ergebnis = await ausfuehren('ordner_listen', { limit: 5 })
    expect(text(ergebnis)).toMatch(/noch nicht geprüft/)
  })

  it('Werkzeug nicht auf der Liste dieser App', async () => {
    const ergebnis = await ausfuehren('loeschen', { pfad: 'Vortraege/notiz.md', begruendung: 'Test der Sperre' })
    expect(ergebnis.isError).toBe(true)
    expect(text(ergebnis)).toMatch(/läuft nicht auf diesem Gerät/)
  })
})
