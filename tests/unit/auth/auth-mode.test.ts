/**
 * Welle O1: Der Anmelde-Modus kommt aus KS_AUTH_MODE und muss ausdruecklich
 * gesetzt sein. Fehlend oder unbekannt ist ein Fehler, kein stiller Rueckfall
 * auf "clerk" (docs/contracts/no-silent-fallbacks.md).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAuthMode, parseAuthMode } from '@/lib/auth/mode'
import { authCapabilities, getAuthCapabilities } from '@/lib/auth/capabilities'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('parseAuthMode', () => {
  it('kennt genau die Modi clerk und lokal', () => {
    expect(parseAuthMode('clerk')).toBe('clerk')
    expect(parseAuthMode('lokal')).toBe('lokal')
  })

  it('verzeiht Leerraum um den Wert', () => {
    expect(parseAuthMode('  lokal\n')).toBe('lokal')
  })

  it('wirft bei fehlendem oder leerem Wert und nennt die Variable', () => {
    expect(() => parseAuthMode(undefined)).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    expect(() => parseAuthMode('')).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    expect(() => parseAuthMode('   ')).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
  })

  it('wirft bei unbekanntem Wert, auch bei anderer Schreibweise', () => {
    for (const value of ['Clerk', 'LOKAL', 'local', 'none', 'true']) {
      expect(() => parseAuthMode(value), value).toThrow(/ist unbekannt/)
    }
  })
})

describe('getAuthMode', () => {
  it('liest den Modus bei jedem Aufruf frisch aus der Umgebung', () => {
    vi.stubEnv('KS_AUTH_MODE', 'clerk')
    expect(getAuthMode()).toBe('clerk')
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    expect(getAuthMode()).toBe('lokal')
  })

  it('wirft ohne KS_AUTH_MODE, statt still clerk zu nehmen', () => {
    vi.stubEnv('KS_AUTH_MODE', undefined)
    expect(() => getAuthMode()).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
  })

  it('wirft bei unbekanntem KS_AUTH_MODE', () => {
    vi.stubEnv('KS_AUTH_MODE', 'offline')
    expect(() => getAuthMode()).toThrow(/"offline" ist unbekannt/)
  })
})

describe('Faehigkeit "mehrere Nutzer"', () => {
  it('gibt es mit Clerk, nicht im lokalen Modus', () => {
    expect(authCapabilities('clerk').multipleUsers).toBe(true)
    expect(authCapabilities('lokal').multipleUsers).toBe(false)
  })

  it('folgt auf dem Server dem gesetzten Modus und wirft ohne ihn', () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    expect(getAuthCapabilities().multipleUsers).toBe(false)
    vi.stubEnv('KS_AUTH_MODE', undefined)
    expect(() => getAuthCapabilities()).toThrow(/KS_AUTH_MODE/)
  })
})
