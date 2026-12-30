/**
 * Welle H6, B4/B5: Die LESENDEN Werkzeuge auf GERAETE_WERKZEUGE tragen auf
 * dem Geraet. Ausgefuehrt wie im Abholer: In-Memory-MCP mit den echten
 * Werkzeugen, als lokaler Besitzer, gegen einen echten Ordner einer
 * Buero-Library mit bestandener Kennungspruefung (`geraet-aufbau.ts`).
 * Gestummelt: der Library-Dienst (Steckbrief wie von der Web-Instanz) und das Netz.
 * Dazu: Die Liste ist genau die Summe der belegten Werkzeuge (Lesen, Schreiben, Auftraege).
 */
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const gefragtAls = vi.hoisted(() => [] as string[])

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      isOwner: async () => false,
      getUserLibraries: async () => [],
      getLibraryById: async (id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
      getLibrary: async (email: string, id: string) => {
        gefragtAls.push(email)
        return id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null
      },
    }),
  },
}))

import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { GERAETE_WERKZEUGE } from '@/lib/mcp/geraete-werkzeuge'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'
import { fuehreAuftragAus } from '@/lib/verbindung/bruecken-ausfuehrung'
import { GEPRUEFT, ausfuehren, gemerkt, ordnerAbbauen, ordnerAufbauen, text, verbinden } from './geraet-aufbau'

let ordner: string

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz im Test') }))
  ordner = await ordnerAufbauen()
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await ordnerAbbauen(ordner)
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
  it('die Liste ist genau die Summe der belegten Werkzeuge; die lesenden haben hier je einen Fall', () => {
    expect([...GERAETE_WERKZEUGE.keys()].sort()).toEqual([...GEPRUEFT.lesen, ...GEPRUEFT.schreiben, ...GEPRUEFT.auftraege, ...GEPRUEFT.twinsUndIndex].sort())
    expect(Object.keys(FAELLE).sort()).toEqual([...GEPRUEFT.lesen].sort())
    for (const name of GEPRUEFT.lesen) expect(WERKZEUG_RECHTE.get(name)?.stufe).toBe('lesen')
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
