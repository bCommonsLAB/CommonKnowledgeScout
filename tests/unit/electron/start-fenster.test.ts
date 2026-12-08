/**
 * @fileoverview Tests fuer das Startfenster der Desktop-App (Welle L7):
 * Kanaele zwischen Main, Preload und Seite passen zusammen, die Dateien liegen
 * im Installer, und wer das Startfenster vor dem Ende schliesst, beendet die App.
 */
import { readFileSync } from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import { createRequire } from 'module'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const WURZEL = path.resolve(__dirname, '../../..')
const lies = (datei: string) => readFileSync(path.join(WURZEL, datei), 'utf8')

interface StartFensterModul {
  KANAL: Record<'schritt' | 'fehler' | 'beenden' | 'protokoll', string>
  zeigeStartfenster: (opts: Record<string, unknown>) => {
    bereit: Promise<void>
    schritt: (m: string) => void
    fehler: (f: { titel: string; grund: string; hinweis: string }) => void
    schliessen: () => void
  }
}
const modul = require('../../../electron/start-fenster.js') as StartFensterModul

/** BrowserWindow-Attrappe mit den Aufrufen, die start-fenster.js braucht */
class FensterAttrappe extends EventEmitter {
  static letztes: FensterAttrappe | null = null
  zerstoert = false
  gezeigt = false
  gesendet: Array<[string, unknown]> = []
  webContents = Object.assign(new EventEmitter(), {
    send: (kanal: string, daten: unknown) => { this.gesendet.push([kanal, daten]) },
  })
  constructor(public optionen: Record<string, unknown>) { super(); FensterAttrappe.letztes = this }
  removeMenu() {}
  loadFile() { setTimeout(() => this.emit('ready-to-show'), 0) }
  show() { this.gezeigt = true }
  isDestroyed() { return this.zerstoert }
  setTitle() {}
  focus() {}
  close() { this.zerstoert = true; this.emit('closed') }
}

function oeffne() {
  const beenden = vi.fn()
  const ipcMain = { handle: vi.fn(), removeHandler: vi.fn() }
  const fenster = modul.zeigeStartfenster({
    BrowserWindow: FensterAttrappe, ipcMain, shell: { openPath: vi.fn() }, beenden, protokollPfad: '/log/main.log', version: '1.2.3',
  })
  return { fenster, beenden, ipcMain, attrappe: FensterAttrappe.letztes as FensterAttrappe }
}

describe('Startfenster', () => {
  it('erscheint sichtbar und meldet Schritte und Fehler ueber die festen Kanaele', async () => {
    const { fenster, attrappe } = oeffne()
    await fenster.bereit
    expect(attrappe.gezeigt).toBe(true)
    fenster.schritt('Datenbank wird vorbereitet …')
    fenster.fehler({ titel: 'T', grund: 'G', hinweis: 'H' })
    expect(attrappe.gesendet).toEqual([
      [modul.KANAL.schritt, 'Datenbank wird vorbereitet …'],
      [modul.KANAL.fehler, { titel: 'T', grund: 'G', hinweis: 'H' }],
    ])
  })

  it('beendet die App, wenn die Person es vor dem Ende schliesst', async () => {
    const { fenster, beenden, attrappe } = oeffne()
    await fenster.bereit
    attrappe.close()
    expect(beenden).toHaveBeenCalledTimes(1)
  })

  it('beendet die App NICHT, wenn der Start es planmaessig schliesst', async () => {
    const { fenster, beenden } = oeffne()
    await fenster.bereit
    fenster.schliessen()
    expect(beenden).not.toHaveBeenCalled()
  })

  it('Preload und Seite nutzen dieselben Kanaele wie start-fenster.js', () => {
    const preload = lies('electron/start-fenster-preload.js')
    for (const kanal of Object.values(modul.KANAL)) expect(preload).toContain(`'${kanal}'`)
    const seite = lies('electron/start-fenster.html')
    for (const id of ['schritt', 'fehler-titel', 'fehler-grund', 'fehler-hinweis', 'beenden', 'protokoll']) {
      expect(seite).toContain(`id="${id}"`)
    }
    // Seite ohne Netz: nur eigene Inhalte, keine fremden Quellen
    expect(seite).toContain("default-src 'none'")
    expect(seite).not.toMatch(/\bsrc="https?:/)
  })

  it('alle Dateien des Starts liegen im Installer', () => {
    const konfig = lies('electron-builder.yml')
    for (const datei of ['start-ablauf.js', 'start-fenster.js', 'start-fenster.html', 'start-fenster-preload.js']) {
      expect(konfig).toContain(`- electron/${datei}`)
    }
  })
})
