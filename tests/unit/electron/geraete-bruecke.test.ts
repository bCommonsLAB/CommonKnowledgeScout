/**
 * @fileoverview electron/geraete-bruecke.js (Welle O4): Rueckziel erkennen,
 * verschluesselte Ablage, kein Speichern ohne sicheren Schluesselbund.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { createRequire } from 'module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

interface Ablage {
  ablageSicher: () => boolean
  ablageLesen: () => Promise<string | null>
  ablageSchreiben: (inhalt: string) => Promise<void>
  ablageLoeschen: () => Promise<void>
}

interface BrueckeModul {
  BRUECKE_SCHLUESSEL: string
  ablagePfad: (userDataDir: string) => string
  erreichtRueckziel: (adresse: string, rueck: string) => boolean
  erstelleGeraeteBruecke: (opts: Record<string, unknown>) => Ablage
  registriereGeraeteBruecke: (opts: Record<string, unknown>) => void
}

const modul = require('../../../electron/geraete-bruecke.js') as BrueckeModul

/** Attrappe von `safeStorage`: kehrt die Bytes um, damit Klartext nie in der Datei steht. */
function safeStorage(verfuegbar = true, backend = 'gnome_libsecret') {
  return {
    isEncryptionAvailable: () => verfuegbar,
    getSelectedStorageBackend: () => backend,
    encryptString: (s: string) => Buffer.from(Buffer.from(s, 'utf8').reverse()),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString('utf8'),
  }
}

let ordner: string

beforeEach(() => {
  ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-bruecke-'))
})

afterEach(() => {
  fs.rmSync(ordner, { recursive: true, force: true })
  delete (globalThis as Record<string, unknown>)[modul.BRUECKE_SCHLUESSEL]
})

function bruecke(opts: Record<string, unknown> = {}): Ablage {
  return modul.erstelleGeraeteBruecke({
    safeStorage: safeStorage(), BrowserWindow: class {}, userDataDir: ordner, elternFenster: () => null, plattform: 'win32', ...opts,
  })
}

describe('erreichtRueckziel', () => {
  const rueck = 'https://web.example.org/geraet-verbinden/fertig'
  it('nur gleicher Ursprung und gleicher Pfad', () => {
    expect(modul.erreichtRueckziel(`${rueck}?code=x&zustand=y`, rueck)).toBe(true)
    expect(modul.erreichtRueckziel('https://web.example.org/geraet-verbinden?x=1', rueck)).toBe(false)
    expect(modul.erreichtRueckziel('https://boese.example.org/geraet-verbinden/fertig?code=x', rueck)).toBe(false)
    expect(modul.erreichtRueckziel('http://web.example.org/geraet-verbinden/fertig', rueck)).toBe(false)
    expect(modul.erreichtRueckziel('kein url', rueck)).toBe(false)
  })
})

describe('Ablage', () => {
  it('schreibt verschluesselt, liest zurueck, loescht', async () => {
    const b = bruecke()
    expect(await b.ablageLesen()).toBeNull()
    await b.ablageSchreiben('{"schluessel":"ksg_geheim"}')
    const roh = fs.readFileSync(modul.ablagePfad(ordner), 'utf8')
    expect(roh).not.toContain('ksg_geheim')
    expect(await b.ablageLesen()).toBe('{"schluessel":"ksg_geheim"}')
    await b.ablageLoeschen()
    expect(fs.existsSync(modul.ablagePfad(ordner))).toBe(false)
    await b.ablageLoeschen()
  })

  it('ohne Schluesselbund oder mit basic_text unter Linux: nicht sicher, nichts geschrieben', async () => {
    const ohne = bruecke({ safeStorage: safeStorage(false) })
    expect(ohne.ablageSicher()).toBe(false)
    await expect(ohne.ablageSchreiben('x')).rejects.toThrow(/Schlüsselbund/)
    const basic = bruecke({ safeStorage: safeStorage(true, 'basic_text'), plattform: 'linux' })
    expect(basic.ablageSicher()).toBe(false)
    expect(bruecke({ safeStorage: safeStorage(true, 'basic_text'), plattform: 'win32' }).ablageSicher()).toBe(true)
    expect(fs.existsSync(modul.ablagePfad(ordner))).toBe(false)
  })

  it('registriert sich unter dem Schluessel, den der Next-Server liest', () => {
    modul.registriereGeraeteBruecke({ safeStorage: safeStorage(), BrowserWindow: class {}, userDataDir: ordner, elternFenster: () => null })
    expect(modul.BRUECKE_SCHLUESSEL).toBe('__ksGeraeteBruecke')
    expect(typeof ((globalThis as Record<string, unknown>).__ksGeraeteBruecke as Ablage).ablageLesen).toBe('function')
  })
})

describe('Ordner waehlen (Welle H3b)', () => {
  type Dialog = { showOpenDialog: (...args: unknown[]) => Promise<{ canceled: boolean; filePaths: string[] }> }
  const mitDialog = (antwort: { canceled: boolean; filePaths: string[] }) => ({
    safeStorage: safeStorage(), BrowserWindow: class {}, userDataDir: os.tmpdir(), elternFenster: () => null,
    dialog: { showOpenDialog: async () => antwort } satisfies Dialog,
  })

  it('liefert den Pfad oder null bei Abbruch', async () => {
    const waehle = (b: Ablage) => (b as unknown as { ordnerWaehlen: (t: string) => Promise<string | null> }).ordnerWaehlen('Titel')
    expect(await waehle(modul.erstelleGeraeteBruecke(mitDialog({ canceled: false, filePaths: ['/nas/buero'] })))).toBe('/nas/buero')
    expect(await waehle(modul.erstelleGeraeteBruecke(mitDialog({ canceled: true, filePaths: [] })))).toBeNull()
  })

  it('ohne Dialog laut', async () => {
    const b = modul.erstelleGeraeteBruecke({ safeStorage: safeStorage(), BrowserWindow: class {}, userDataDir: os.tmpdir(), elternFenster: () => null })
    await expect((b as unknown as { ordnerWaehlen: (t: string) => Promise<string | null> }).ordnerWaehlen('T')).rejects.toThrow(/keinen Ordner-Dialog/)
  })
})
