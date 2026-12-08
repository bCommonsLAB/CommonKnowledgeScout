/**
 * Verbinden von App zu Web-Instanz im Ganzen (Welle O4): Die App-Seite
 * (`src/lib/verbindung/**`) spricht ueber einen Fetch-Stummel direkt mit den
 * echten Routen der Web-Seite. Das Anmelde-Fenster ist eine Attrappe, die die
 * angemeldete Person bestaetigen laesst. Geprueft: Verbinden, Liste,
 * Widerruf am Server → Liste weg mit Meldung, Trennen, Ablehnungen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getUserLibraries: async () => [{ id: 'web-lib', label: 'Gemeinsame Library' }],
      getSharedLibrariesForUser: async () => [],
      // E10: die Library hat einen eigenen Secretary-Zugang; die Besitzerin bekommt ihn.
      getLibrary: async (_email: string, id: string) => (id === 'web-lib'
        ? { id, label: 'Gemeinsame Library', config: { secretaryService: { useCustomConfig: true, apiUrl: 'https://secretary.example.org', apiKey: 'sk-web-lib-geheim' } } }
        : null),
      isOwner: async (_email: string, id: string) => id === 'web-lib',
    }),
  },
}))

import { attrappe } from '../db/mongo-attrappe'
import { GET as infoGet } from '@/app/api/geraete/info/route'
import { POST as einloesenPost } from '@/app/api/geraete/einloesen/route'
import { POST as fernPost } from '@/app/api/geraete/fern/route'
import { anfrageStellen, geraeteListen, geraetWiderrufen } from '@/lib/geraete/geraete-schluessel-service'
import { datenortDerLibrary } from '@/lib/db/datenort'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { trennen, verbinden, VerbindenFehler, verbindungsStand } from '@/lib/verbindung/verbinden'
import { verbundeneLibrariesAbrufen } from '@/lib/verbindung/verbundene-libraries'

const WEB = 'https://web.example.org'
const PERSON = 'person@example.org'

interface FensterVerhalten { art: 'bestaetigen' | 'abbrechen' | 'fremder-zustand' | 'geschlossen' }

function attrappenBruecke(sicher = true): GeraeteBruecke & { inhalt: string | null; fenster: FensterVerhalten } {
  const b = {
    inhalt: null as string | null,
    fenster: { art: 'bestaetigen' } as FensterVerhalten,
    ablageSicher: () => sicher,
    ablageLesen: async () => b.inhalt,
    ablageSchreiben: async (s: string) => { b.inhalt = s },
    ablageLoeschen: async () => { b.inhalt = null },
    anmeldeFenster: async (start: string, rueck: string) => {
      if (b.fenster.art === 'geschlossen') throw new Error('Das Anmelde-Fenster wurde geschlossen; Verbinden abgebrochen.')
      const p = new URL(start).searchParams
      const zustand = b.fenster.art === 'fremder-zustand' ? 'fremd' : p.get('zustand') ?? ''
      if (b.fenster.art === 'abbrechen') return `${rueck}?${new URLSearchParams({ abgebrochen: '1', zustand })}`
      const code = await anfrageStellen(PERSON, p.get('name') ?? '', p.get('challenge') ?? '')
      return `${rueck}?${new URLSearchParams({ code, zustand })}`
    },
  }
  return b
}

let erreichbar = true
const gesehen: string[] = []

async function webInstanz(eingabe: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(eingabe))
  if (!erreichbar || url.origin !== WEB) throw new TypeError('fetch failed')
  gesehen.push(`${init?.method ?? 'GET'} ${url.pathname}`)
  const request = new Request(url, init)
  if (url.pathname === '/api/geraete/info') return infoGet()
  if (url.pathname === '/api/geraete/einloesen') return einloesenPost(request)
  if (url.pathname === '/api/geraete/fern') return fernPost(request)
  return new Response('nicht gefunden', { status: 404 })
}

let bruecke: ReturnType<typeof attrappenBruecke>

beforeEach(() => {
  attrappe.leeren()
  erreichbar = true
  gesehen.length = 0
  bruecke = attrappenBruecke()
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  vi.stubGlobal('fetch', vi.fn(webInstanz))
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Verbinden', () => {
  it('legt den Schluessel verschluesselt ab; der Stand zeigt ihn nie', async () => {
    const stand = await verbinden(`${WEB}/irgendwo`)
    expect(stand).toMatchObject({ verbunden: true, adresse: WEB })
    expect(JSON.stringify(stand)).not.toMatch(/ksg_/)
    expect(JSON.stringify(await verbindungsStand())).not.toMatch(/ksg_/)
    expect(bruecke.inhalt).toMatch(/"schluessel":"ksg_[0-9a-f]{64}"/)
    expect(await geraeteListen(PERSON)).toHaveLength(1)
  })

  it('ohne Bruecke oder ohne Schluesselbund: kein Verbinden, mit Begruendung', async () => {
    delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
    expect(await verbindungsStand()).toMatchObject({ moeglich: false })
    await expect(verbinden(WEB)).rejects.toThrow(/Desktop-App/)
    ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = attrappenBruecke(false)
    await expect(verbinden(WEB)).rejects.toThrow(/Schlüsselbund/)
  })

  it('falsche oder unerreichbare Adresse: verstaendliche Meldung, nichts abgelegt', async () => {
    await expect(verbinden('ftp://web.example.org')).rejects.toThrow()
    await expect(verbinden('https://andere.example.org')).rejects.toThrow(/antwortet niemand/)
    erreichbar = false
    await expect(verbinden(WEB)).rejects.toThrow(/antwortet niemand/)
    expect(bruecke.inhalt).toBeNull()
  })

  it('Abbruch und fremde Antwort im Fenster legen nichts ab', async () => {
    bruecke.fenster = { art: 'abbrechen' }
    await expect(verbinden(WEB)).rejects.toThrow(/abgebrochen/)
    bruecke.fenster = { art: 'fremder-zustand' }
    await expect(verbinden(WEB)).rejects.toThrow(/nicht zu dieser Anmeldung/)
    bruecke.fenster = { art: 'geschlossen' }
    await expect(verbinden(WEB)).rejects.toThrow(VerbindenFehler)
    expect(bruecke.inhalt).toBeNull()
  })

  it('zweites Verbinden ohne Trennen wird abgelehnt', async () => {
    await verbinden(WEB)
    await expect(verbinden(WEB)).rejects.toThrow(/Schon verbunden/)
  })
})

describe('Libraries der Web-Instanz', () => {
  it('listet sie als verbunden und traegt den Datenort ein', async () => {
    await verbinden(WEB)
    const antwort = await verbundeneLibrariesAbrufen(['lokal-lib'])
    expect(antwort).toEqual({
      status: 'ok', adresse: WEB,
      libraries: [{
        id: 'web-lib', label: 'Gemeinsame Library', rolle: 'owner', auchAufDiesemGeraet: false,
        secretary: { art: 'uebernommen', seit: expect.any(String) },
      }],
    })
    expect(JSON.stringify(antwort)).not.toContain('sk-web-lib-geheim')
    expect(datenortDerLibrary('web-lib')).toEqual({ art: 'web-instanz', adresse: WEB })
  })

  it('Widerruf am Server: Liste weg mit Meldung, kein Rueckgriff auf alte Daten', async () => {
    await verbinden(WEB)
    await verbundeneLibrariesAbrufen([])
    const [geraet] = await geraeteListen(PERSON)
    await geraetWiderrufen(PERSON, geraet.kennung)
    const antwort = await verbundeneLibrariesAbrufen([])
    expect(antwort).toMatchObject({ status: 'abgelehnt', meldung: expect.stringMatching(/nicht mehr zugelassen/) })
    expect(datenortDerLibrary('web-lib')).toEqual({ art: 'eigene-datenbank' })
  })

  it('Netz weg: sagt es, statt still lokal weiterzumachen; der gemerkte Datenort bleibt (H2)', async () => {
    await verbinden(WEB)
    await verbundeneLibrariesAbrufen([])
    erreichbar = false
    expect(await verbundeneLibrariesAbrufen([])).toMatchObject({ status: 'nicht-erreichbar' })
    expect(datenortDerLibrary('web-lib')).toEqual({ art: 'web-instanz', adresse: WEB })
  })

  it('nicht verbunden: eigener Grund', async () => {
    expect(await verbundeneLibrariesAbrufen([])).toMatchObject({ status: 'nicht-verbunden' })
  })
})

describe('Trennen', () => {
  it('widerruft am Server und loescht auf dem Geraet', async () => {
    await verbinden(WEB)
    expect(await trennen()).toMatchObject({ amServerWiderrufen: true })
    expect(bruecke.inhalt).toBeNull()
    expect(await geraeteListen(PERSON)).toHaveLength(0)
  })

  it('Server nicht erreichbar: lokal geloescht, Hinweis auf die Geraeteseite', async () => {
    await verbinden(WEB)
    erreichbar = false
    const ergebnis = await trennen()
    expect(ergebnis.amServerWiderrufen).toBe(false)
    expect(ergebnis.meldung).toMatch(/Verbundene Geräte/)
    expect(bruecke.inhalt).toBeNull()
  })

  it('unlesbare Ablage: Stand meldet die Stoerung, Trennen raeumt weg', async () => {
    bruecke.inhalt = 'kein json'
    expect(await verbindungsStand()).toMatchObject({ verbunden: false, stoerung: expect.stringMatching(/unlesbar/) })
    expect(await trennen()).toMatchObject({ amServerWiderrufen: false })
    expect(bruecke.inhalt).toBeNull()
  })
})
