/**
 * Welle O3 (Desktop lokal): kleine Bausteine, die die Modi unterscheiden.
 * - Index-Ort: unter `postgres` ohne MongoDB-Sammlung, unter `mongodb` wie bisher.
 * - Secretary: fehlende Verbindung scheitert mit Klartext, wo man sie eintraegt.
 * - Library-Anlage: ohne Konto-Verbindungen ist der Speicher `local` vorgewaehlt.
 * - Einstellungen: ohne mehrere Nutzer nur „Meine Bibliothek“.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { indexOrtFuer, mongoSammlung } from '@/lib/repositories/index-ort'
import { verlangeSecretaryVerbindung } from '@/lib/external-jobs/secretary-url'
import { LEERE_ANTWORTEN, leereAntworten } from '@/lib/library-setup/wizard-antworten'
import { gruppenFuer } from '@/components/settings/settings-nav-gruppen'
import { authCapabilities } from '@/lib/auth/capabilities'

afterEach(() => { vi.unstubAllEnvs() })

const MIT = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: 'doc_meta__lib-1' } } } }
const OHNE = { id: 'lib-2', config: {} }

describe('indexOrtFuer', () => {
  it('postgres: eine neue Library ohne Sammlungsnamen hat trotzdem einen Ort', () => {
    vi.stubEnv('KS_DB_MODE', 'postgres')
    const ort = indexOrtFuer(OHNE)
    expect(ort).toEqual({ libraryId: 'lib-2', sammlung: null })
    expect(() => mongoSammlung(ort)).toThrow(/Collection-Name nicht in Config gefunden für Library lib-2/)
  })

  it('mongodb: ohne Sammlungsnamen wirft es wie bisher, mit Namen unveraendert', () => {
    vi.stubEnv('KS_DB_MODE', 'mongodb')
    expect(() => indexOrtFuer(OHNE)).toThrow(/Collection-Name nicht in Config gefunden für Library lib-2/)
    const ort = indexOrtFuer(MIT)
    expect(ort).toEqual({ libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' })
    expect(mongoSammlung(ort)).toBe('doc_meta__lib-1')
  })

  it('ohne Modus scheitert es laut', () => {
    vi.stubEnv('KS_DB_MODE', '')
    expect(() => indexOrtFuer(OHNE)).toThrow(/KS_DB_MODE/)
  })
})

describe('verlangeSecretaryVerbindung', () => {
  it('nennt, was fehlt und wo man es eintraegt', () => {
    expect(() => verlangeSecretaryVerbindung(undefined, 'k')).toThrow(/SECRETARY_SERVICE_URL fehlt.*Einstellungen → Erweitert → Verarbeitung/)
    expect(() => verlangeSecretaryVerbindung(' http://s ', '  ')).toThrow(/SECRETARY_SERVICE_API_KEY fehlt/)
    expect(verlangeSecretaryVerbindung(' http://s ', ' k ')).toEqual({ baseUrl: 'http://s', apiKey: 'k' })
  })
})

describe('leereAntworten', () => {
  it('ohne Konto-Verbindungen ist der Speicher lokal, sonst bleibt alles offen', () => {
    expect(leereAntworten(true)).toEqual(LEERE_ANTWORTEN)
    expect(leereAntworten(false)).toEqual({ ...LEERE_ANTWORTEN, speicherTyp: 'local' })
  })
})

describe('gruppenFuer', () => {
  it('lokal: meSpace und Verbindung; mit Anmeldung alle Raeume ausser Verbindung (O4)', () => {
    const ids = (modus: 'lokal' | 'clerk') => gruppenFuer(false, authCapabilities(modus)).map((g) => g.id)
    expect(ids('lokal')).toEqual(['mespace', 'verbindung'])
    expect(ids('clerk')).toEqual(['mespace', 'wespace', 'account', 'usspace'])
  })
})
