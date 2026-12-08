/**
 * @fileoverview Tests fuer electron/start-ablauf.js (Welle L7, Regel 6):
 * Startfenster zuerst, Schritte danach in fester Reihenfolge; scheitert einer,
 * bleibt das Startfenster mit Grund und Hinweis stehen.
 */
import { readFileSync } from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

interface Fehler { titel: string; grund: string; hinweis: string }
interface Startfenster {
  bereit: Promise<void>
  schritt: (meldung: string) => void
  fehler: (f: Fehler) => void
  schliessen: () => void
}
interface Schritt { meldung: string; fehlerTitel: string; ausfuehren: () => void | Promise<void> }
type Ergebnis = { ok: true } | { ok: false; schritt: number; titel: string; grund: string }
interface StartAblauf {
  fuehreStartAus: (opts: { startfenster: Startfenster; schritte: Schritt[]; hinweis: string }) => Promise<Ergebnis>
}

const { fuehreStartAus } = require('../../../electron/start-ablauf.js') as StartAblauf

/** Startfenster-Attrappe, die jedes Ereignis in eine Liste schreibt */
function attrappe() {
  const ereignisse: string[] = []
  let zeigen: () => void = () => {}
  const startfenster: Startfenster = {
    bereit: new Promise<void>((resolve) => { zeigen = () => { ereignisse.push('bild'); resolve() } }),
    schritt: (m) => ereignisse.push(`schritt:${m}`),
    fehler: (f) => ereignisse.push(`fehler:${f.titel}|${f.grund}|${f.hinweis}`),
    schliessen: () => ereignisse.push('zu'),
  }
  return { startfenster, ereignisse, zeigen: () => zeigen() }
}

describe('fuehreStartAus', () => {
  it('startet keinen Schritt vor dem ersten Bild', async () => {
    const a = attrappe()
    const lauf = fuehreStartAus({
      startfenster: a.startfenster,
      hinweis: 'h',
      schritte: [{ meldung: 'Datenbank', fehlerTitel: 'x', ausfuehren: () => { a.ereignisse.push('migration') } }],
    })
    await Promise.resolve()
    expect(a.ereignisse).toEqual([])
    a.zeigen()
    await expect(lauf).resolves.toEqual({ ok: true })
    expect(a.ereignisse).toEqual(['bild', 'schritt:Datenbank', 'migration', 'zu'])
  })

  it('haelt beim ersten Fehler an, meldet ihn und laesst das Startfenster offen', async () => {
    const a = attrappe()
    a.zeigen()
    const ergebnis = await fuehreStartAus({
      startfenster: a.startfenster,
      hinweis: 'Protokoll: C:/main.log',
      schritte: [
        { meldung: 'Eins', fehlerTitel: 'T1', ausfuehren: () => {} },
        { meldung: 'Zwei', fehlerTitel: 'Datenbank kaputt', ausfuehren: async () => { throw new Error('Platte voll') } },
        { meldung: 'Drei', fehlerTitel: 'T3', ausfuehren: () => { a.ereignisse.push('drei lief') } },
      ],
    })
    expect(ergebnis).toEqual({ ok: false, schritt: 1, titel: 'Datenbank kaputt', grund: 'Platte voll' })
    expect(a.ereignisse).toEqual([
      'bild', 'schritt:Eins', 'schritt:Zwei', 'fehler:Datenbank kaputt|Platte voll|Protokoll: C:/main.log',
    ])
  })

  it('meldet auch einen Fehler ohne Text laut', async () => {
    const a = attrappe()
    a.zeigen()
    const ergebnis = await fuehreStartAus({
      startfenster: a.startfenster,
      hinweis: 'h',
      schritte: [{ meldung: 'Eins', fehlerTitel: 'T', ausfuehren: () => { throw new Error('') } }],
    })
    expect(ergebnis.ok).toBe(false)
    expect(a.ereignisse.at(-1)).toBe('fehler:T|Error ohne Beschreibung (Einzelheiten im Protokoll).|h')
  })

  it('verlangt mindestens einen Schritt', async () => {
    const a = attrappe()
    await expect(fuehreStartAus({ startfenster: a.startfenster, hinweis: 'h', schritte: [] })).rejects.toThrow(/mindestens einen Schritt/)
  })
})

describe('electron/main.js haelt Regel 6 ein', () => {
  const main = readFileSync(path.resolve(__dirname, '../../../electron/main.js'), 'utf8')

  it('spielt Migrationen nicht beim Laden der Datei ein, sondern als Schritt nach dem Startfenster', () => {
    expect(main).not.toMatch(/^const vorbereitung\b/m)
    expect(main).not.toMatch(/^\s*(await\s+)?bereiteDatenbankVor\(\)/m)
    const fenster = main.indexOf('zeigeStartfenster({')
    const migration = main.indexOf('ausfuehren: bereiteDatenbankVor')
    const handler = main.indexOf('await holeHandler(); }')
    const oberflaeche = main.indexOf('ausfuehren: createWindow')
    expect(fenster).toBeGreaterThan(0)
    expect(migration).toBeGreaterThan(fenster)
    expect(handler).toBeGreaterThan(migration)
    expect(oberflaeche).toBeGreaterThan(handler)
  })

  it('legt den Next.js-Handler nicht beim Laden der Datei an', () => {
    expect(main).not.toMatch(/^const handlerPromise\s*=/m)
  })
})
