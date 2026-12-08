/**
 * Hilfen des Gewichts-Tests (`schale-gewicht.ts`), ohne Build pruefbar:
 * Summe des Grundstocks, laute Fehler bei fremdem Manifest, Treiber-Funde —
 * und dass jedes Treiber-Kennzeichen wirklich im Code seines Pakets steht.
 * Sonst suchte der Test nach etwas, das nie vorkommt, und bliebe immer gruen.
 */

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gewichtDesGrundstocks, treiberInBrowserDateien, TREIBER_KENNZEICHEN } from './schale-gewicht'

/** Ordner unter `node_modules`, in dem das Kennzeichen in einer `.js`-Datei steht. */
const FUNDORT: Record<string, string> = {
  mongodb: 'mongodb/lib',
  'postgres (postgres.js)': 'postgres/src',
  '@electric-sql/pglite': '@electric-sql/pglite/dist',
  'drizzle-orm': 'drizzle-orm',
  webdav: 'webdav/dist/web',
  '@azure/storage-blob': '@azure/storage-blob/dist/browser/generated/src/models',
}

/** Nur die Dateien direkt im Ordner, ohne Unterordner: schnell genug fuer jeden Testlauf. */
function enthaelt(ordner: string, kennzeichen: string): boolean {
  return readdirSync(ordner, { withFileTypes: true })
    .filter((eintrag) => eintrag.isFile() && eintrag.name.endsWith('.js'))
    .some((eintrag) => readFileSync(join(ordner, eintrag.name), 'utf8').includes(kennzeichen))
}

describe('Gewicht der Schale — Hilfen', () => {
  it('summiert die JS-Dateien des obersten Layouts, jede nur einmal', () => {
    const manifest = { pages: { '/layout': ['a.js', 'b.js', 'a.js', 'stil.css'], '/page': ['c.js'] } }
    const groessen: Record<string, number> = { 'a.js': 1000, 'b.js': 24 }
    expect(gewichtDesGrundstocks(manifest, (datei) => groessen[datei])).toEqual({ dateien: ['a.js', 'b.js'], bytes: 1024 })
  })

  it('wirft laut, wenn das Manifest anders aussieht', () => {
    expect(() => gewichtDesGrundstocks({}, () => 0)).toThrow(/pages/)
    expect(() => gewichtDesGrundstocks({ pages: { '/page': ['a.js'] } }, () => 0)).toThrow(/\/layout/)
    expect(() => gewichtDesGrundstocks({ pages: { '/layout': [] } }, () => 0)).toThrow(/\/layout/)
  })

  it('meldet je Datei die Treiber, deren Kennzeichen darin stehen', () => {
    const funde = treiberInBrowserDateien([
      { pfad: 'sauber.js', inhalt: 'console.log(1)' },
      { pfad: 'schmutzig.js', inhalt: 'throw new MongoServerSelectionError(); req.method="PROPFIND"' },
    ])
    expect(funde).toEqual([
      { datei: 'schmutzig.js', treiber: 'mongodb' },
      { datei: 'schmutzig.js', treiber: 'webdav' },
    ])
  })

  it.each(TREIBER_KENNZEICHEN.map((eintrag) => [eintrag.treiber, eintrag.kennzeichen]))(
    'Kennzeichen von %s steht im Paket',
    (treiber, kennzeichen) => {
      const ordner = FUNDORT[treiber]
      expect(ordner, `kein Fundort fuer ${treiber}`).toBeDefined()
      expect(enthaelt(join(process.cwd(), 'node_modules', ordner), kennzeichen)).toBe(true)
    },
  )
})
