// Gemeinsame Helfer der PGlite-Probe (Welle O0, Plan offline-desktop).
// Kein Produktcode: nur Messwerkzeug fuer docs/analysis/pglite-probe.md.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { btree_gin } from '@electric-sql/pglite/contrib/btree_gin'

export const HIER = path.dirname(fileURLToPath(import.meta.url))
export const DATEN = path.join(HIER, 'daten')
export const ERGEBNISSE = path.join(HIER, 'ergebnisse')

export const ERWEITERUNGEN = { vector, pg_trgm, unaccent, citext, btree_gin }

/** PGlite mit Ablage im Dateisystem und allen gepruefen Erweiterungen oeffnen. */
export async function oeffnePglite(ordner, optionen = {}) {
  fs.mkdirSync(ordner, { recursive: true })
  const t0 = performance.now()
  const pg = await PGlite.create({ dataDir: ordner, extensions: ERWEITERUNGEN, ...optionen })
  const startMs = performance.now() - t0
  return { pg, startMs }
}

/** Groesse eines Ordners in Bytes (rekursiv). */
export function ordnerGroesse(ordner) {
  let summe = 0
  for (const eintrag of fs.readdirSync(ordner, { withFileTypes: true })) {
    const voll = path.join(ordner, eintrag.name)
    if (eintrag.isDirectory()) summe += ordnerGroesse(voll)
    else summe += fs.statSync(voll).size
  }
  return summe
}

/** Arbeitsspeicher: RSS jetzt, Spitzen-RSS des Prozesses, WebAssembly-Speicher von PGlite. */
export function speicher(pg) {
  const mu = process.memoryUsage()
  // `mod` ist in den Typen geschuetzt, in JavaScript aber lesbar.
  const wasm = pg?.mod?.wasmMemory?.buffer?.byteLength
  return {
    rssMB: mb(mu.rss),
    spitzenRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
    wasmMB: wasm === undefined ? null : mb(wasm),
    heapJsMB: mb(mu.heapUsed),
    arrayBuffersMB: mb(mu.arrayBuffers),
  }
}

export function mb(bytes) {
  return Math.round((bytes / 1024 / 1024) * 10) / 10
}

/**
 * Misst Dauer und die laengste Blockade der Ereignisschleife waehrend `fn`.
 * Die Blockade zeigt, ob PGlite den Node-Prozess (und damit den Next-Server
 * im Electron-Hauptprozess) anhaelt.
 */
export async function messe(fn) {
  let letzter = performance.now()
  let maxLuecke = 0
  const takt = setInterval(() => {
    const jetzt = performance.now()
    maxLuecke = Math.max(maxLuecke, jetzt - letzter)
    letzter = jetzt
  }, 10)
  const t0 = performance.now()
  try {
    const ergebnis = await fn()
    const ms = performance.now() - t0
    maxLuecke = Math.max(maxLuecke, performance.now() - letzter)
    return { ms: Math.round(ms), blockadeMaxMs: Math.round(maxLuecke), ergebnis }
  } finally {
    clearInterval(takt)
  }
}

/**
 * Ergebnis-JSON schreiben (klein, ohne Rohdaten). Eine Zeile je Datei: Es
 * sind Rohwerte zum Nachrechnen, die Tabellen stehen im Bericht.
 */
export function schreibeErgebnis(name, daten, leise = false) {
  fs.mkdirSync(ERGEBNISSE, { recursive: true })
  const datei = path.join(ERGEBNISSE, `${name}.json`)
  fs.writeFileSync(datei, JSON.stringify(daten) + '\n')
  if (!leise) console.log(`[Probe] Ergebnis geschrieben: ${path.relative(HIER, datei)}`)
}

/** Deterministischer Zufall (mulberry32), damit Laeufe vergleichbar bleiben. */
export function zufall(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
