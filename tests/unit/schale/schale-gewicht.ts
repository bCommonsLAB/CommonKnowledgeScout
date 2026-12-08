/**
 * Reine Hilfen fuer den Gewichts-Test der Schale (`schale-gewicht.test.ts`).
 * Ohne Dateizugriff, damit sie auch ohne Build pruefbar sind
 * (`schale-gewicht-hilfen.test.ts`).
 */

/** Eintrag des obersten Layouts im App-Build-Manifest von Next. */
const LAYOUT = '/layout'

export interface Grundstock {
  dateien: string[]
  bytes: number
}

interface AppBuildManifest {
  pages: Record<string, string[]>
}

function istManifest(wert: unknown): wert is AppBuildManifest {
  if (typeof wert !== 'object' || wert === null) return false
  const pages = (wert as { pages?: unknown }).pages
  return typeof pages === 'object' && pages !== null
}

/**
 * Browser-Dateien, die das oberste Layout auf jeder Seite verlangt, und ihre
 * Summe in Byte. Wirft laut, wenn das Manifest anders aussieht als erwartet:
 * Ein neuer Aufbau von Next darf nicht als „leichte Schale" durchgehen.
 */
export function gewichtDesGrundstocks(manifest: unknown, groesse: (datei: string) => number): Grundstock {
  if (!istManifest(manifest)) throw new Error('app-build-manifest.json hat kein Feld "pages" — Aufbau von Next geaendert?')
  const eintrag = manifest.pages[LAYOUT]
  if (!Array.isArray(eintrag) || eintrag.length === 0) {
    throw new Error(`app-build-manifest.json kennt "${LAYOUT}" nicht — Aufbau von Next geaendert?`)
  }
  const dateien = [...new Set(eintrag.filter((datei) => datei.endsWith('.js')))]
  return { dateien, bytes: dateien.reduce((summe, datei) => summe + groesse(datei), 0) }
}

/**
 * Kennzeichen je Treiber: eine Zeichenkette, die im Code des Pakets steht und
 * die auch ein verkleinerter Build nicht umbenennt. Gefunden am 07.12.2026 in
 * `node_modules` (Welle L6).
 */
export const TREIBER_KENNZEICHEN: ReadonlyArray<{ treiber: string; kennzeichen: string }> = [
  { treiber: 'mongodb', kennzeichen: 'MongoServerSelectionError' },
  { treiber: 'postgres (postgres.js)', kennzeichen: 'CONNECTION_DESTROYED' },
  { treiber: '@electric-sql/pglite', kennzeichen: 'PGlite is closed' },
  { treiber: 'drizzle-orm', kennzeichen: 'drizzle:Name' },
  { treiber: 'webdav', kennzeichen: 'PROPFIND' },
  { treiber: '@azure/storage-blob', kennzeichen: 'x-ms-blob-type' },
]

export interface TreiberFund {
  datei: string
  treiber: string
}

/** Welche Browser-Datei welchen Treiber enthaelt; leer heisst: Regel R1 gehalten. */
export function treiberInBrowserDateien(dateien: ReadonlyArray<{ pfad: string; inhalt: string }>): TreiberFund[] {
  return dateien.flatMap(({ pfad, inhalt }) =>
    TREIBER_KENNZEICHEN.filter(({ kennzeichen }) => inhalt.includes(kennzeichen)).map(({ treiber }) => ({ datei: pfad, treiber })),
  )
}

/**
 * Kennzeichen der Anmelde-Bibliothek (Welle L7): Zeichenketten aus dem Code
 * von Clerk, die auch ein verkleinerter Build behaelt. `@clerk/clerk-react`
 * steht als Paketname in den SDK-Angaben, `clerk.browser.js` ist die Datei,
 * die Clerk im Browser nachlaedt. Gefunden am 08.12.2026 in `node_modules`.
 */
export const CLERK_KENNZEICHEN: ReadonlyArray<string> = ['@clerk/clerk-react', 'clerk.browser.js']

/** Dateien, in denen ein Clerk-Kennzeichen steht; leer heisst: Clerk nicht im Buendel. */
export function clerkInDateien(dateien: ReadonlyArray<{ pfad: string; inhalt: string }>): string[] {
  return dateien.filter(({ inhalt }) => CLERK_KENNZEICHEN.some((k) => inhalt.includes(k))).map(({ pfad }) => pfad)
}
