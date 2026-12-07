/**
 * @fileoverview Riegel: Was der Electron-Hauptprozess zur Laufzeit lädt, muss
 * unter `dependencies` stehen — sonst fehlt es im Installer.
 *
 * Befund 04.12.2026: Seit Version 1.2.92 startete die Desktop-App nicht mehr.
 * Das Protokoll zeigte beim ersten Befehl `Cannot find module 'dotenv'`.
 * Ursache: `dotenv` war am 13.06.2026 nach `devDependencies` gewandert
 * („nur Tests/Tooling"), `electron/main.js` lud es aber beim Start.
 * electron-builder packt nur `dependencies` in den Installer. Weder Tests noch
 * Build noch CI merkten etwas — der Fehler zeigte sich erst beim Nutzer, und
 * weil die App vor der Update-Prüfung abstürzte, konnte sie sich nicht einmal
 * selbst reparieren.
 *
 * Seit dem Umbau auf `electron/desktop-config.js` liest der Hauptprozess seine
 * Konfiguration mit `util.parseEnv` (in Node eingebaut) und lädt `dotenv` nicht
 * mehr. Der Riegel bleibt für jedes andere Paket.
 *
 * Dieser Test prüft deshalb die Verpackung, nicht den Code: Jedes Paket, das
 * eine in `electron-builder.yml` gepackte Datei aus `electron/` per
 * `require()` oder `import()` lädt, muss in `dependencies` stehen.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { join } from 'node:path'

const WURZEL = process.cwd()

interface PaketManifest {
  dependencies?: Record<string, string>
}

/** Von Electron selbst bereitgestellt, nie aus node_modules. */
const VON_ELECTRON_GELIEFERT = new Set(['electron'])

/** Alle `electron/*.js`, die electron-builder laut `files` in den Installer packt. */
function gepackteElectronDateien(): string[] {
  const konfig = readFileSync(join(WURZEL, 'electron-builder.yml'), 'utf-8')
  const dateien = [...konfig.matchAll(/^\s*-\s*["']?(electron\/[^"'\s]+\.js)["']?\s*$/gm)].map(
    (t) => t[1]
  )
  if (dateien.length === 0) {
    throw new Error('electron-builder.yml: keine electron/*.js unter files gefunden')
  }
  return dateien
}

/** Paketname aus einem Modul-Bezeichner: `@a/b/c` → `@a/b`, `x/y` → `x`. */
function paketName(bezeichner: string): string {
  const teile = bezeichner.split('/')
  return bezeichner.startsWith('@') ? teile.slice(0, 2).join('/') : teile[0]
}

function istEingebaut(name: string): boolean {
  return name.startsWith('node:') || builtinModules.includes(name)
}

/** Externe Pakete, die eine Datei per `require('x')` oder `import('x')` lädt. */
function externePakete(datei: string): string[] {
  const inhalt = readFileSync(join(WURZEL, datei), 'utf-8')
  const gefunden = new Set<string>()
  for (const t of inhalt.matchAll(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const bezeichner = t[1]
    if (bezeichner.startsWith('.') || bezeichner.startsWith('/')) continue
    const name = paketName(bezeichner)
    if (istEingebaut(name) || VON_ELECTRON_GELIEFERT.has(name)) continue
    gefunden.add(name)
  }
  return [...gefunden]
}

describe('Electron-Installer: Laufzeit-Pakete', () => {
  const manifest = JSON.parse(
    readFileSync(join(WURZEL, 'package.json'), 'utf-8')
  ) as PaketManifest
  const abhaengigkeiten = manifest.dependencies ?? {}
  const dateien = gepackteElectronDateien()

  it('findet die gepackten Electron-Dateien', () => {
    expect(dateien).toContain('electron/main.js')
  })

  it.each(dateien)('%s lädt nur Pakete aus dependencies', (datei) => {
    const fehlend = externePakete(datei).filter((name) => !(name in abhaengigkeiten))
    expect(
      fehlend,
      `${datei} lädt ${fehlend.join(', ')} — steht nicht unter dependencies und fehlt deshalb im Installer`
    ).toEqual([])
  })
})

/**
 * Befund 07.12.2026 (Welle O3, Probe mit gepackter App): Der eingebettete
 * Next-Server brach mit `Cannot find module 'react'` ab. `react` und
 * `react-dom` standen seit dem ersten Commit nur unter `devDependencies`;
 * Next laedt sie aber zur Laufzeit selbst. Pflicht-Peers von `next` muessen
 * deshalb unter `dependencies` stehen.
 */
interface NextManifest {
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
}

describe('Electron-Installer: Pflicht-Peers von next', () => {
  it('stehen unter dependencies', () => {
    const manifest = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf-8')) as PaketManifest
    const next = JSON.parse(readFileSync(join(WURZEL, 'node_modules', 'next', 'package.json'), 'utf-8')) as NextManifest
    const pflicht = Object.keys(next.peerDependencies ?? {}).filter((n) => next.peerDependenciesMeta?.[n]?.optional !== true)
    expect(pflicht).toEqual(expect.arrayContaining(['react', 'react-dom']))
    expect(pflicht.filter((n) => !(n in (manifest.dependencies ?? {})))).toEqual([])
  })
})
