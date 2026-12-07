/**
 * Gewicht der Schale (Regel R4 der Ladezeiten-Analyse, Welle L6;
 * `docs/analysis/ladezeiten-und-nachladen.md` §9 und §13).
 *
 * Liest nach `pnpm build` aus `.next/app-build-manifest.json`, welche
 * Browser-Dateien das oberste Layout auf JEDER Seite verlangt (der
 * „Grundstock"), und summiert ihre Groesse auf der Platte. Dazu prueft er,
 * dass keine Browser-Datei Treiber-Code enthaelt (Regel R1).
 *
 * Ohne Build gibt es nichts zu wiegen: Dann ueberspringt der Test laut
 * (`it.skip` mit Grund im Namen plus Warnung im Protokoll), statt still
 * gruen zu sein. Wer die Schale wiegen will, baut vorher: `pnpm build`.
 */

import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gewichtDesGrundstocks, treiberInBrowserDateien } from './schale-gewicht'

const NEXT = join(process.cwd(), '.next')
const MANIFEST = join(NEXT, 'app-build-manifest.json')

/**
 * Obergrenze des Grundstocks in KB (roh, 1 KB = 1.024 Byte).
 *
 * Bezug (§13): nach L1 und L3 1.213 KB; mit L1 (d) auf master 1.010 KB,
 * nach L6 1.006 KB (gemessen 07.12.2026). Die Grenze laesst 5 % Luft
 * (rund 50 KB): Das faengt eine neue Abhaengigkeit mittlerer Groesse oder
 * einen Sammel-Einstieg im Layout (Befund 1: damals +1.900 KB), nicht aber
 * kleine Aenderungen am Bestand. Wird der Grundstock kleiner, die Grenze
 * nachziehen; waechst er mit Absicht, die Begruendung hier eintragen.
 */
const GRENZE_KB = 1060

const gebaut = existsSync(MANIFEST)
if (!gebaut) {
  console.warn('[schale-gewicht] Kein Build unter .next gefunden — Gewicht und Treiber NICHT geprueft. Vorher `pnpm build`.')
}

function browserDateien(ordner: string): string[] {
  if (!existsSync(ordner)) return []
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name)
    if (statSync(pfad).isDirectory()) return browserDateien(pfad)
    return name.endsWith('.js') ? [pfad] : []
  })
}

describe('Gewicht der Schale (R4) und kein Treiber im Browser (R1)', () => {
  if (!gebaut) {
    it.skip('UEBERSPRUNGEN: kein Build unter .next — erst `pnpm build`, dann diesen Test', () => {})
    return
  }

  it(`Grundstock jeder Seite bleibt unter ${GRENZE_KB} KB`, () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as unknown
    const gewicht = gewichtDesGrundstocks(manifest, (datei) => statSync(join(NEXT, datei)).size)
    expect(gewicht.dateien.length).toBeGreaterThan(0)
    expect(Math.round(gewicht.bytes / 1024), `Grundstock: ${gewicht.dateien.length} Dateien`).toBeLessThanOrEqual(GRENZE_KB)
  })

  it('keine Browser-Datei enthaelt Datenbank-, Speicher- oder Medien-Treiber', () => {
    const dateien = browserDateien(join(NEXT, 'static', 'chunks'))
    expect(dateien.length).toBeGreaterThan(0)
    const funde = treiberInBrowserDateien(dateien.map((pfad) => ({ pfad, inhalt: readFileSync(pfad, 'utf8') })))
    expect(funde).toEqual([])
  })
})
