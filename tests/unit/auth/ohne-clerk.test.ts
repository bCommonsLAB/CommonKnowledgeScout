/**
 * Build ohne Anmeldung (Welle L7): Mit `KS_AUTH_MODE=lokal` gebaut, zeigen
 * `@clerk/nextjs` und `@clerk/nextjs/server` auf Ersatzmodule. Geprueft wird
 * ohne Build: die Weiche in `next.config.js`, dass die Ersatzmodule jeden aus
 * Clerk geholten Namen fuehren und laut scheitern, und die Sperre zur Laufzeit.
 * Ob im gebauten Buendel wirklich kein Clerk steht, prueft
 * `tests/unit/schale/ohne-clerk-buendel.test.ts` nach einem Build.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import * as ersatzClient from '@/lib/auth/ohne-clerk/nextjs'
import * as ersatzServer from '@/lib/auth/ohne-clerk/server'
import { OHNE_CLERK_GEBAUT } from '@/lib/auth/ohne-clerk/fehlt'
import { pruefeModusZumBuendel } from '@/lib/auth/mode'

const require = createRequire(import.meta.url)
const WURZEL = process.cwd()
const NEXT_CONFIG = join(WURZEL, 'next.config.js')

interface NextConfig {
  env: Record<string, string>
  webpack: (config: { resolve: { alias: Record<string, string> } }, opts: { isServer: boolean }) => { resolve: { alias: Record<string, string> } }
}

function ladeNextConfig(modus: string | undefined): NextConfig {
  const vorher = process.env.KS_AUTH_MODE
  if (modus === undefined) delete process.env.KS_AUTH_MODE
  else process.env.KS_AUTH_MODE = modus
  try {
    delete require.cache[require.resolve(NEXT_CONFIG)]
    return require(NEXT_CONFIG) as NextConfig
  } finally {
    if (vorher === undefined) delete process.env.KS_AUTH_MODE
    else process.env.KS_AUTH_MODE = vorher
  }
}

function aliasFuer(modus: string | undefined, isServer: boolean): Record<string, string> {
  return ladeNextConfig(modus).webpack({ resolve: { alias: {} } }, { isServer }).resolve.alias
}

/** Alle Quelldateien unter src/ und packages/ */
function quellen(ordner: string): string[] {
  if (!existsSync(ordner)) return []
  return readdirSync(ordner).flatMap((name) => {
    if (name === 'node_modules') return []
    const pfad = join(ordner, name)
    if (statSync(pfad).isDirectory()) return quellen(pfad)
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [pfad] : []
  })
}

/** Namen, die der Quelltext als Wert (nicht `import type`) aus einem Clerk-Paket holt */
function geholteNamen(paket: string): Set<string> {
  const namen = new Set<string>()
  const muster = new RegExp(`import\\s+(?!type\\b)\\{([^}]*)\\}\\s*from\\s*['"]${paket.replace('/', '\\/')}['"]`, 'g')
  for (const datei of [...quellen(join(WURZEL, 'src')), ...quellen(join(WURZEL, 'packages'))]) {
    for (const treffer of readFileSync(datei, 'utf8').matchAll(muster)) {
      for (const teil of treffer[1].split(',')) {
        const name = teil.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]
        if (name && !teil.trim().startsWith('type ')) namen.add(name)
      }
    }
  }
  return namen
}

describe('next.config.js: Weiche fuer die Anmelde-Bibliothek', () => {
  afterEach(() => { delete require.cache[require.resolve(NEXT_CONFIG)] })

  it('KS_AUTH_MODE=lokal: Clerk zeigt im Browser- und Server-Buendel auf die Ersatzmodule', () => {
    for (const isServer of [false, true]) {
      const alias = aliasFuer('lokal', isServer)
      expect(alias['@clerk/nextjs$']).toBe(join(WURZEL, 'src/lib/auth/ohne-clerk/nextjs.ts'))
      expect(alias['@clerk/nextjs/server$']).toBe(join(WURZEL, 'src/lib/auth/ohne-clerk/server.ts'))
      expect(existsSync(alias['@clerk/nextjs$'])).toBe(true)
      expect(existsSync(alias['@clerk/nextjs/server$'])).toBe(true)
    }
    expect(ladeNextConfig('lokal').env.KS_AUTH_BUENDEL).toBe('ohne-clerk')
  })

  it('KS_AUTH_MODE=clerk oder ohne Wert: Clerk bleibt im Buendel', () => {
    for (const modus of ['clerk', undefined]) {
      const alias = aliasFuer(modus, false)
      expect(Object.keys(alias).some((k) => k.startsWith('@clerk/'))).toBe(false)
      expect(ladeNextConfig(modus).env.KS_AUTH_BUENDEL).toBe('mit-clerk')
    }
  })

  it('ein unbekannter Modus bricht den Build ab', () => {
    expect(() => ladeNextConfig('irgendwas')).toThrow(/beim Build unbekannt/)
  })
})

describe('Ersatzmodule fuer Clerk', () => {
  it('fuehren jeden Namen, den der Quelltext aus @clerk/nextjs holt', () => {
    const namen = geholteNamen('@clerk/nextjs')
    expect(namen.has('ClerkProvider') && namen.has('useUser')).toBe(true)
    const fehlend = [...namen].filter((n) => !(n in ersatzClient))
    expect(fehlend).toEqual([])
  })

  it('fuehren jeden Namen, den der Quelltext aus @clerk/nextjs/server holt', () => {
    const namen = geholteNamen('@clerk/nextjs/server')
    expect(namen.has('auth') && namen.has('clerkMiddleware')).toBe(true)
    const fehlend = [...namen].filter((n) => !(n in ersatzServer))
    expect(fehlend).toEqual([])
  })

  it('Clerk wird nur in der Anmelde-Schicht geholt', () => {
    const ausserhalb = [...quellen(join(WURZEL, 'src')), ...quellen(join(WURZEL, 'packages'))]
      .filter((d) => !d.includes(join('src', 'lib', 'auth')))
      .filter((d) => /from\s*['"]@clerk\//.test(readFileSync(d, 'utf8')))
    expect(ausserhalb).toEqual([])
  })

  it('jede Ersatzfunktion scheitert laut mit Namen und Grund', () => {
    for (const [name, wert] of [...Object.entries(ersatzClient), ...Object.entries(ersatzServer)]) {
      expect(typeof wert).toBe('function')
      expect(() => (wert as () => unknown)()).toThrow(new RegExp(`${name}\\(\\) aufgerufen`))
      expect(() => (wert as () => unknown)()).toThrow(OHNE_CLERK_GEBAUT)
    }
  })
})

describe('Laufzeit: Modus und Buendel passen zusammen', () => {
  it('ohne Clerk gebaut laeuft nur der Modus lokal', () => {
    expect(pruefeModusZumBuendel('lokal', 'ohne-clerk')).toBe('lokal')
    expect(() => pruefeModusZumBuendel('clerk', 'ohne-clerk')).toThrow(/ohne Anmeldung gebaut/)
  })

  it('mit Clerk gebaut (oder ohne Next-Build) laufen beide Modi', () => {
    for (const buendel of ['mit-clerk', undefined]) {
      expect(pruefeModusZumBuendel('clerk', buendel)).toBe('clerk')
      expect(pruefeModusZumBuendel('lokal', buendel)).toBe('lokal')
    }
  })

  it('ein unbekannter Buendel-Wert scheitert laut', () => {
    expect(() => pruefeModusZumBuendel('lokal', 'halb')).toThrow(/KS_AUTH_BUENDEL="halb" ist unbekannt/)
  })
})
