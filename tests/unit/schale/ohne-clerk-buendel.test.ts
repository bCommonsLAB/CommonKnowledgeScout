/**
 * Clerk nicht im Buendel, wenn ohne Anmeldung gebaut (Welle L7, Regel R2
 * „Was nur eine Betriebsart braucht, laedt nur sie").
 *
 * Liest nach `pnpm build`, mit welchem Anmelde-Buendel gebaut wurde
 * (`KS_AUTH_BUENDEL` aus `.next/required-server-files.json`). Bei
 * `ohne-clerk` (Build mit `KS_AUTH_MODE=lokal`, wie der Desktop-Installer)
 * darf keine Browser- und keine Server-Datei Clerk enthalten. Bei `mit-clerk`
 * prueft er die Gegenprobe: Dann MUSS Clerk im Browser stehen, sonst taugen
 * die Kennzeichen nichts. Ohne Build ueberspringt er laut.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CLERK_KENNZEICHEN, clerkInDateien } from './schale-gewicht'

const NEXT = join(process.cwd(), '.next')
const SERVER_DATEIEN = join(NEXT, 'required-server-files.json')

function jsDateien(ordner: string): string[] {
  if (!existsSync(ordner)) return []
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name)
    if (statSync(pfad).isDirectory()) return jsDateien(pfad)
    return name.endsWith('.js') ? [pfad] : []
  })
}

function gelesen(ordner: string) {
  return jsDateien(ordner).map((pfad) => ({ pfad, inhalt: readFileSync(pfad, 'utf8') }))
}

/** Anmelde-Buendel des Builds, wie next.config.js es eingetragen hat */
function buendelDesBuilds(): string | null {
  if (!existsSync(SERVER_DATEIEN)) return null
  const inhalt = JSON.parse(readFileSync(SERVER_DATEIEN, 'utf8')) as { config?: { env?: Record<string, unknown> } }
  const wert = inhalt.config?.env?.KS_AUTH_BUENDEL
  if (wert !== 'ohne-clerk' && wert !== 'mit-clerk') {
    throw new Error(`KS_AUTH_BUENDEL im Build ist "${String(wert)}" — next.config.js traegt es nicht mehr ein?`)
  }
  return wert
}

const buendel = buendelDesBuilds()
if (buendel === null) {
  console.warn('[ohne-clerk-buendel] Kein Build unter .next — Clerk im Buendel NICHT geprueft. Vorher `pnpm build`.')
}

describe('Anmelde-Bibliothek im Buendel (L7)', () => {
  if (buendel === null) {
    it.skip('UEBERSPRUNGEN: kein Build unter .next — erst `pnpm build`, dann diesen Test', () => {})
    return
  }

  if (buendel === 'ohne-clerk') {
    it('ohne Anmeldung gebaut: keine Browser-Datei enthaelt Clerk', () => {
      const dateien = gelesen(join(NEXT, 'static', 'chunks'))
      expect(dateien.length).toBeGreaterThan(0)
      expect(clerkInDateien(dateien)).toEqual([])
    })

    it('ohne Anmeldung gebaut: keine Server-Datei enthaelt Clerk', () => {
      const dateien = gelesen(join(NEXT, 'server'))
      expect(dateien.length).toBeGreaterThan(0)
      expect(clerkInDateien(dateien)).toEqual([])
    })
    return
  }

  it(`mit Clerk gebaut: die Kennzeichen (${CLERK_KENNZEICHEN.join(', ')}) finden Clerk im Browser`, () => {
    expect(clerkInDateien(gelesen(join(NEXT, 'static', 'chunks'))).length).toBeGreaterThan(0)
  })
})
