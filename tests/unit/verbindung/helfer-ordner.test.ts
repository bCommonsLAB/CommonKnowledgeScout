/**
 * Welle H3b: Dateien bei den Helfern. Der Ordner liegt je Rechner in der
 * Verbindungsdatei; Zugriff gibt es nur nach bestandener Kennungspruefung
 * fuer genau diesen Ordner. An der Web-Instanz (ohne Bruecke) wirft der
 * Speicher laut. Die Web-Instanz ist ein Fetch-Stummel, der Ordner echt.
 */
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({
  libraryDateiNachSpeichern: async () => ({ geschrieben: true, aktion: 'neu', pfad: '.knowledgescout/library.json' }),
}))

import { faehigkeitenFuerLibrary } from '@/lib/db/umsetzung'
import { fernText } from '@/lib/geraete/fern-daten'
import { kennungAusRelativemPfad } from '@/lib/storage/pfad-kennung'
import { serverStorageDrivers } from '@/lib/storage/storage-factory-server'
import { datenortWieNachNeustart, merkeLibrariesDerVerbindung } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { helferOrdnerFuerZugriff, waehleHelferOrdner } from '@/lib/verbindung/helfer-ordner'
import { verbundeneLibraryOeffnen } from '@/lib/verbindung/verbundene-library-oeffnen'
import { leseVerbindung, schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'

const WEB = 'https://web.example.org'
const LIB: GemerkteLibrary = { id: 'buero', label: 'Büro', rolle: 'co-creator', auchAufDiesemGeraet: false }
const STECKBRIEF = { id: 'buero', label: 'Büro', type: 'helfer', path: '', isEnabled: true, config: {} }
let ordner: string
let gewaehlt: string | null
let indexKennungen: string[]
let bruecke: GeraeteBruecke

function json(inhalt: unknown): Response {
  return new Response(fernText(inhalt), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  ordner = await mkdtemp(path.join(tmpdir(), 'helfer-'))
  await mkdir(path.join(ordner, 'Vortraege'))
  await writeFile(path.join(ordner, 'Vortraege', 'a.mp3'), 'x')
  gewaehlt = ordner
  indexKennungen = [kennungAusRelativemPfad('Vortraege/a.mp3')]
  let inhalt: string | null = null
  bruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
    ordnerWaehlen: async () => gewaehlt,
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  await schreibeVerbindung(bruecke, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-08T10:00:00.000Z', libraries: [{ ...LIB, steckbrief: STECKBRIEF }],
  })
  datenortWieNachNeustart()
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { aufruf } = JSON.parse(String(init?.body)) as { aufruf: string }
    if (aufruf === 'library.lesen') return json({ library: STECKBRIEF })
    if (aufruf === 'index.listMetaDocsForSlugScan') return json(indexKennungen.map((fileId) => ({ fileId })))
    throw new Error(`unerwarteter Aufruf ${aufruf}`)
  }))
})

afterEach(async () => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await rm(ordner, { recursive: true, force: true })
})

describe('Zugriff nur mit Ordner und bestandener Pruefung', () => {
  it('an der Web-Instanz (ohne Bruecke) wirft der Speicher laut', async () => {
    delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
    await expect(serverStorageDrivers.helfer({ ...STECKBRIEF, type: 'helfer' })).rejects.toThrow(/liest sie nicht selbst/)
  })

  it('ohne gewaehlten Ordner: Klartext, keine Dateien', async () => {
    await expect(helferOrdnerFuerZugriff('buero')).rejects.toThrow(/noch kein Ordner gewählt/)
    const antwort = await verbundeneLibraryOeffnen('buero')
    expect(antwort).toMatchObject({ status: 'ok', dateien: { ordner: null, frei: false } })
    expect(await faehigkeitenFuerLibrary('buero', 'co-creator')).toMatchObject({ dateien: false })
  })

  it('Ordner waehlen, oeffnen: Pruefung gleich, Dateien frei, Library-Datei nachgezogen', async () => {
    expect(await waehleHelferOrdner('buero')).toBe(ordner)
    await expect(helferOrdnerFuerZugriff('buero')).rejects.toThrow(/noch nicht geprüft/)
    const antwort = await verbundeneLibraryOeffnen('buero')
    expect(antwort).toMatchObject({ status: 'ok', dateien: { ordner, frei: true, libraryDatei: 'neu', pruefung: { ergebnis: 'gleich' } } })
    if (antwort.status !== 'ok') throw new Error('nicht ok')
    expect(antwort.library.faehigkeiten).toMatchObject({ dateien: true, auftraege: false, aendern: false })
    expect(await helferOrdnerFuerZugriff('buero')).toBe(ordner)
    const provider = await serverStorageDrivers.helfer({ ...STECKBRIEF, type: 'helfer' })
    expect((await provider.listItemsById('root')).map((i) => i.metadata.name)).toEqual(['Vortraege'])
  })

  it('abweichende Kennung: gesperrt mit Klartext, nichts nachgezogen', async () => {
    indexKennungen = [kennungAusRelativemPfad('vortraege/a.mp3')]
    await waehleHelferOrdner('buero')
    const antwort = await verbundeneLibraryOeffnen('buero')
    expect(antwort).toMatchObject({ status: 'ok', dateien: { frei: false, pruefung: { ergebnis: 'abweichend' } } })
    expect(antwort.status === 'ok' && antwort.dateien?.libraryDatei).toBeFalsy()
    await expect(helferOrdnerFuerZugriff('buero')).rejects.toThrow(/gesperrt.*anders als die Web-Instanz/)
  })

  it('Abbruch im Dialog aendert nichts; ohne Ordnerwahl der Bruecke laut', async () => {
    gewaehlt = null
    expect(await waehleHelferOrdner('buero')).toBeNull()
    expect((await leseVerbindung(bruecke))?.libraries?.[0].dateien).toBeUndefined()
    delete bruecke.ordnerWaehlen
    await expect(waehleHelferOrdner('buero')).rejects.toThrow(/keinen Ordner-Dialog/)
  })
})

describe('Ordner bleibt beim Neuladen der Liste', () => {
  it('merkeLibrariesDerVerbindung behaelt Steckbrief und Ordner', async () => {
    await waehleHelferOrdner('buero')
    await merkeLibrariesDerVerbindung([LIB])
    const gemerkt = (await leseVerbindung(bruecke))?.libraries?.[0]
    expect(gemerkt).toMatchObject({ steckbrief: STECKBRIEF, dateien: { pfad: ordner } })
  })
})
