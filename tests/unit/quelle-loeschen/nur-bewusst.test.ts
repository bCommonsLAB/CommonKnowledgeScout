/**
 * Riegel (shadow-twin-contracts §10): Nur die drei bewussten Loeschwege rufen
 * `src/lib/quelle-loeschen/`. Verschieben, Umbenennen, Abgleich und die
 * Speicher-Provider duerfen keinen Twin loeschen.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('nur Dateiliste (Route), loeschen und verwaisten_twin_loeschen nutzen den Loeschweg', () => {
  const treffer = readdirSync('src', { recursive: true, encoding: 'utf-8' })
    .filter((p) => /\.tsx?$/.test(p) && !p.startsWith(join('lib', 'quelle-loeschen')))
    .filter((p) => readFileSync(join('src', p), 'utf-8').includes("'@/lib/quelle-loeschen/"))
  expect(treffer.map((p) => p.replaceAll('\\', '/')).sort()).toEqual([
    'app/api/library/[libraryId]/quellen/loeschen/route.ts',
    'lib/mcp/storage/tools-info-loeschen.ts',
    'lib/mcp/tools-verwaister-twin.ts',
  ])
})
