/**
 * Geraete-Seite, E10 (08.12.2026): Beim Abruf der Liste uebernimmt die App je
 * Library den Secretary-Zugang (nur wo sie mitgestaltet), legt ihn
 * verschluesselt ab und zeigt der Oberflaeche nur den Stand. Ein von Hand
 * eingetragener Secretary hat Vorrang; ohne Zugang wirft die Aufloesung.
 * Die Web-Instanz ist ein Fetch-Stummel; ihre Rechte prueft
 * `tests/unit/geraete/fern-secretary.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))

import { fernText } from '@/lib/geraete/fern-daten'
import { secretaryConfigDerLibrary } from '@/lib/external-jobs/secretary-config-der-library'
import { OhneSecretaryZugangFehler } from '@/lib/external-jobs/secretary-geraet'
import { datenortWieNachNeustart, vergissLibrariesDerVerbindung } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { secretaryHandEintragen, secretaryHandEntfernen, SecretaryHandFehler } from '@/lib/verbindung/secretary-hand'
import { leseVerbindung, schreibeVerbindung } from '@/lib/verbindung/verbindung-ablage'
import { verbundeneLibrariesAbrufen } from '@/lib/verbindung/verbundene-libraries'
import { GET as handGET, PUT as handPUT } from '@/app/api/verbindung/secretary/route'

const WEB = 'https://web.example.org'
const ALT = 'sk-library-alt-111111'
const NEU = 'sk-library-neu-222222'
const HAND = 'sk-buero-eigen-333333'
const MASKIERT = 'sk-lib********1111'

let libraries: Array<{ id: string; label: string; rolle: string }> = []
let zugangSchluessel = ALT
let secretaryErreichbar = true
const gefragt: string[] = []
let protokoll: string[] = []
let bruecke: GeraeteBruecke

function json(status: number, inhalt: unknown): Response {
  return new Response(fernText(inhalt), { status, headers: { 'Content-Type': 'application/json' } })
}

async function antwortDerWebInstanz(aufruf: string, argumente: Record<string, unknown>): Promise<Response> {
  if (aufruf === 'libraries.meine') return json(200, { libraries })
  if (aufruf !== 'secretary.zugang') throw new Error(`unerwartet: ${aufruf}`)
  const id = String(argumente.libraryId)
  gefragt.push(id)
  if (!secretaryErreichbar) throw new TypeError('fetch failed')
  if (id === 'fern-ohne') return json(200, { ok: true, zugang: null, grund: 'library-ohne-eigenen-zugang', meldung: 'Kein eigener.' })
  if (libraries.find((l) => l.id === id)?.rolle === 'reader') return json(403, { fehler: 'kein-zugriff', meldung: 'nein' })
  return json(200, { ok: true, zugang: { adresse: 'https://secretary.example.org', schluessel: zugangSchluessel, art: 'library' } })
}

const ablage = async () => (await leseVerbindung(bruecke))!
const steckbrief = (id: string) => ({ id, config: { secretaryService: { useCustomConfig: true, apiUrl: 'https://maskiert.example.org', apiKey: MASKIERT } } })

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubEnv('KS_AUTH_MODE', 'lokal')
  libraries = [
    { id: 'fern-eigen', label: 'Eigene', rolle: 'owner' },
    { id: 'fern-ko', label: 'Gemeinsam', rolle: 'co-creator' },
    { id: 'fern-lesen', label: 'Nur lesen', rolle: 'reader' },
    { id: 'fern-ohne', label: 'Ohne', rolle: 'owner' },
  ]
  zugangSchluessel = ALT
  secretaryErreichbar = true
  gefragt.length = 0
  protokoll = []
  for (const art of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, art).mockImplementation((...args: unknown[]) => { protokoll.push(JSON.stringify(args)) })
  }
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { aufruf, argumente } = JSON.parse(String(init?.body)) as { aufruf: string; argumente: Record<string, unknown> | null }
    return antwortDerWebInstanz(aufruf, argumente ?? {})
  }))
  let inhalt: string | null = null
  bruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  await schreibeVerbindung(bruecke, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-08T10:00:00.000Z',
  })
  datenortWieNachNeustart()
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Uebernahme beim Verbinden', () => {
  it('nur wo mitgestaltet wird; Oberflaeche sieht den Stand, nie den Schluessel', async () => {
    const antwort = await verbundeneLibrariesAbrufen([])
    expect(antwort.status).toBe('ok')
    expect(gefragt.sort()).toEqual(['fern-eigen', 'fern-ko', 'fern-ohne'])
    const staende = antwort.status === 'ok' ? Object.fromEntries(antwort.libraries.map((l) => [l.id, l.secretary.art])) : {}
    expect(staende).toEqual({ 'fern-eigen': 'uebernommen', 'fern-ko': 'uebernommen', 'fern-lesen': 'nur-lesen', 'fern-ohne': 'ohne-zugang' })
    expect(JSON.stringify(antwort)).not.toContain(ALT)
    expect(Object.keys((await ablage()).secretary?.libraries ?? {}).sort()).toEqual(['fern-eigen', 'fern-ko'])
    expect(JSON.stringify((await ablage()).libraries)).not.toContain(ALT)
    expect(protokoll.join('\n')).not.toContain(ALT)
  })

  it('getauschter Schluessel kommt beim naechsten Abruf an; herabgestufte Rolle verliert ihn', async () => {
    await verbundeneLibrariesAbrufen([])
    zugangSchluessel = NEU
    libraries = libraries.map((l) => (l.id === 'fern-ko' ? { ...l, rolle: 'reader' } : l))
    await verbundeneLibrariesAbrufen([])
    const gemerkt = (await ablage()).secretary?.libraries ?? {}
    expect(gemerkt['fern-eigen']?.schluessel).toBe(NEU)
    expect(gemerkt['fern-ko']).toBeUndefined()
  })

  it('Web-Instanz nicht erreichbar: bisheriger Zugang bleibt und der Stand sagt es', async () => {
    await verbundeneLibrariesAbrufen([])
    secretaryErreichbar = false
    const antwort = await verbundeneLibrariesAbrufen([])
    const eigen = antwort.status === 'ok' ? antwort.libraries.find((l) => l.id === 'fern-eigen') : undefined
    expect(eigen?.secretary).toMatchObject({ art: 'nicht-abgerufen', bisher: true })
    expect((await ablage()).secretary?.libraries?.['fern-eigen']?.schluessel).toBe(ALT)
  })

  it('widerrufenes Geraet vergisst uebernommene Zugaenge, der eigene bleibt', async () => {
    await verbundeneLibrariesAbrufen([])
    await secretaryHandEintragen('https://secretary.buero.example.org/api', HAND)
    await vergissLibrariesDerVerbindung()
    expect((await ablage()).secretary).toEqual({ hand: expect.objectContaining({ schluessel: HAND }) })
  })
})

describe('Vorrang: von Hand vor uebernommen', () => {
  it('Hand gilt vor Uebernahme, danach wieder die Uebernahme, ohne beides ein Fehler', async () => {
    await verbundeneLibrariesAbrufen([])
    await secretaryHandEintragen('https://secretary.buero.example.org/api/', HAND)
    const mitHand = await secretaryConfigDerLibrary(steckbrief('fern-eigen'))
    expect(mitHand).toMatchObject({ source: 'geraet-hand', override: { overrideBaseUrl: 'https://secretary.buero.example.org/api', overrideApiKey: HAND } })
    expect(mitHand.effective).toMatchObject({ useDirectConnection: true, apiKey: HAND })

    await secretaryHandEntfernen()
    expect(await secretaryConfigDerLibrary(steckbrief('fern-eigen'))).toMatchObject({ source: 'geraet-uebernommen', override: { overrideApiKey: ALT } })
    // Leserin: kein Zugang, der maskierte Schluessel aus dem Steckbrief zaehlt nicht.
    await expect(secretaryConfigDerLibrary(steckbrief('fern-lesen'))).rejects.toBeInstanceOf(OhneSecretaryZugangFehler)
  })

  it('eine Library dieses Geraets nutzt weiter ihre eigenen Einstellungen', async () => {
    await verbundeneLibrariesAbrufen([])
    await secretaryHandEintragen('https://secretary.buero.example.org', HAND)
    const lokal = await secretaryConfigDerLibrary({ id: 'lokal-1', config: { secretaryService: { useCustomConfig: true, apiUrl: 'https://lokal.example.org', apiKey: 'sk-lokal' } } })
    expect(lokal).toMatchObject({ source: 'library-custom', override: { overrideApiKey: 'sk-lokal' } })
  })
})

describe('Eigener Secretary von Hand', () => {
  it('Route zeigt nie den Schluessel; unverschluesselte Adresse wird abgelehnt', async () => {
    const put = await handPUT(new Request('http://app.test/api/verbindung/secretary', {
      method: 'PUT', body: JSON.stringify({ adresse: 'https://secretary.buero.example.org', schluessel: HAND }),
    }))
    expect(put.status).toBe(200)
    const putText = await put.text()
    const getText = await (await handGET()).text()
    for (const text of [putText, getText]) {
      expect(text).toContain('secretary.buero.example.org')
      expect(text).not.toContain(HAND)
    }
    expect(protokoll.join('\n')).not.toContain(HAND)
    await expect(secretaryHandEintragen('http://nas.buero.lan:5001', HAND)).rejects.toBeInstanceOf(SecretaryHandFehler)
    await expect(secretaryHandEintragen('https://secretary.example.org', 'mit leerzeichen')).rejects.toBeInstanceOf(SecretaryHandFehler)
  })

  it('ohne Verbindung laesst sich nichts eintragen', async () => {
    await bruecke.ablageLoeschen()
    await expect(secretaryHandEintragen('https://secretary.example.org', HAND)).rejects.toBeInstanceOf(SecretaryHandFehler)
  })
})
