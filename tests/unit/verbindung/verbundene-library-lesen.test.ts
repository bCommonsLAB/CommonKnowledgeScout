/**
 * Geraete-Seite einer verbundenen Library (Welle H2): Die Wahlstelle schickt
 * Lesen (und seit H3 Schreiben) an die Web-Instanz, eine Kennung an beiden Orten
 * bleibt ein Fehler. Der Datenort ueberlebt einen Neustart (gemerkt in der
 * verschluesselten Verbindungsdatei). Nicht erreichbar: Fehler mit Klartext,
 * kein Rueckgriff auf lokale Daten. Widerrufen: Meldung und keine verbundenen
 * Libraries mehr. Die Web-Instanz ist hier ein Fetch-Stummel mit fertigen
 * Antworten im Format der Fern-Route; die Web-Seite pruefen `tests/unit/geraete/**`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))

import { createChat, listChats } from '@/lib/db/chats-repo'
import { datenortDerLibrary } from '@/lib/db/datenort'
import { faehigkeitenFuerLibrary } from '@/lib/db/umsetzung'
import { fernText } from '@/lib/geraete/fern-daten'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { leseVerbindung, schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'
import { geoeffneteVerbundeneLibraries, verbundeneLibraryOeffnen } from '@/lib/verbindung/verbundene-library-oeffnen'

const WEB = 'https://web.example.org'
const ERSTELLT = '2026-12-01T10:00:00.000Z'

function bruecke(): GeraeteBruecke & { inhalt: string | null } {
  const b = {
    inhalt: null as string | null,
    ablageSicher: () => true,
    ablageLesen: async () => b.inhalt,
    ablageSchreiben: async (s: string) => { b.inhalt = s },
    ablageLoeschen: async () => { b.inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  return b
}

let b: ReturnType<typeof bruecke>
let antwortDerWebInstanz: () => Response
const aufrufe: Array<{ aufruf: string; argumente: Record<string, unknown> }> = []

async function webInstanz(eingabe: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(eingabe))
  if (url.origin !== WEB || url.pathname !== '/api/geraete/fern') throw new TypeError('fetch failed')
  aufrufe.push(JSON.parse(String(init?.body)) as { aufruf: string; argumente: Record<string, unknown> })
  return antwortDerWebInstanz()
}

function json(status: number, inhalt: unknown): Response {
  return new Response(fernText(inhalt), { status, headers: { 'Content-Type': 'application/json' } })
}

async function verbundenMit(libraries: GemerkteLibrary[]): Promise<void> {
  await schreibeVerbindung(b, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: ERSTELLT, libraries,
  })
  datenortWieNachNeustart()
}

const FERN_LIB: GemerkteLibrary = { id: 'fern-1', label: 'Gemeinsam', rolle: 'reader', auchAufDiesemGeraet: false }

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  b = bruecke()
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = b
  aufrufe.length = 0
  antwortDerWebInstanz = () => json(200, [])
  vi.stubGlobal('fetch', vi.fn(webInstanz))
  await verbundenMit([FERN_LIB])
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Datenort nach Neustart', () => {
  it('kommt aus der Verbindungsdatei, ohne die Web-Instanz zu fragen', async () => {
    expect(await faehigkeitenFuerLibrary('fern-1')).toMatchObject({ lesen: true, aendern: false, auftraege: false, dateien: false, kennzeichen: 'verbunden' })
    expect(datenortDerLibrary('fern-1')).toEqual({ art: 'web-instanz', adresse: WEB })
    expect(await faehigkeitenFuerLibrary('lokal-1')).toEqual({
      lesen: true, aendern: true, sterneSetzen: true, fragenStellen: true,
      auftraege: true, auftraegeSehen: true, auftraegeSteuern: true, dateien: true,
    })
    expect(aufrufe).toHaveLength(0)
  })
})

describe('Wahlstelle', () => {
  it('Lesen geht an die Web-Instanz; Datum und Person kommen uebersetzt zurueck', async () => {
    antwortDerWebInstanz = () => json(200, [{ chatId: 'c1', libraryId: 'fern-1', userEmail: '@person', title: 'Frage', createdAt: new Date(ERSTELLT), updatedAt: new Date(ERSTELLT) }])
    const chats = await listChats('fern-1', LOCAL_OWNER_EMAIL, 5)
    expect(aufrufe).toEqual([{ aufruf: 'chats.liste', argumente: { limit: 5, libraryId: 'fern-1' } }])
    expect(chats).toEqual([expect.objectContaining({ chatId: 'c1', userEmail: LOCAL_OWNER_EMAIL, createdAt: new Date(ERSTELLT) })])
  })

  it('Schreiben geht seit H3 an die Web-Instanz, ohne die lokale Kennung der Person', async () => {
    antwortDerWebInstanz = () => json(200, { ok: true })
    await createChat('fern-1', LOCAL_OWNER_EMAIL, 'Neu')
    expect(aufrufe).toEqual([{ aufruf: 'chats.anlegen', argumente: expect.objectContaining({ libraryId: 'fern-1' }) }])
    expect(aufrufe[0].argumente.chat).toMatchObject({ title: 'Neu', createdAt: { '@datum': expect.any(String) } })
    expect(JSON.stringify(aufrufe)).not.toContain(LOCAL_OWNER_EMAIL)
  })

  it('eine Kennung an beiden Orten bleibt ein Fehler', async () => {
    await verbundenMit([{ ...FERN_LIB, auchAufDiesemGeraet: true }])
    await expect(listChats('fern-1', LOCAL_OWNER_EMAIL, 5)).rejects.toThrow(/auf diesem Gerät und an der Web-Instanz/)
    expect(aufrufe).toHaveLength(0)
  })
})

describe('Web-Instanz nicht da oder Geraet widerrufen', () => {
  it('nicht erreichbar: Klartext, kein Ausweichen, Datenort bleibt', async () => {
    antwortDerWebInstanz = () => { throw new TypeError('fetch failed') }
    await expect(listChats('fern-1', LOCAL_OWNER_EMAIL, 5)).rejects.toThrow(/gerade nicht erreichbar/)
    expect(datenortDerLibrary('fern-1')).toEqual({ art: 'web-instanz', adresse: WEB })
  })

  it('widerrufen: Meldung, danach keine verbundenen Libraries mehr, auch nicht nach Neustart', async () => {
    antwortDerWebInstanz = () => json(401, { fehler: 'schluessel-ungueltig', meldung: 'nicht zugelassen' })
    await expect(listChats('fern-1', LOCAL_OWNER_EMAIL, 5)).rejects.toThrow(/Dieses Gerät ist an der Web-Instanz .* nicht mehr zugelassen/)
    expect(datenortDerLibrary('fern-1')).toEqual({ art: 'eigene-datenbank' })
    expect((await leseVerbindung(b))?.libraries).toBeUndefined()
    datenortWieNachNeustart()
    expect(await geoeffneteVerbundeneLibraries()).toEqual([])
  })
})

describe('Oeffnen', () => {
  it('liest den Steckbrief, merkt ihn und fuehrt die Library mit Kennzeichen in der Liste', async () => {
    expect(await geoeffneteVerbundeneLibraries()).toEqual([])
    antwortDerWebInstanz = () => json(200, { library: { id: 'fern-1', label: 'Gemeinsam', type: 'local', path: '', isEnabled: true, config: {} }, rolle: 'reader' })
    expect(await verbundeneLibraryOeffnen('fern-1')).toMatchObject({ status: 'ok' })
    expect(aufrufe).toEqual([{ aufruf: 'library.lesen', argumente: { libraryId: 'fern-1' } }])
    datenortWieNachNeustart()
    const [offen] = await geoeffneteVerbundeneLibraries()
    expect(offen).toMatchObject({ id: 'fern-1', label: 'Gemeinsam', faehigkeiten: { kennzeichen: 'verbunden', aendern: false, dateien: false } })
  })

  it('unbekannte oder doppelte Kennung wird nicht geoeffnet', async () => {
    expect(await verbundeneLibraryOeffnen('gibt-es-nicht')).toMatchObject({ status: 'unbekannt' })
    await verbundenMit([{ ...FERN_LIB, auchAufDiesemGeraet: true }])
    expect(await verbundeneLibraryOeffnen('fern-1')).toMatchObject({ status: 'doppelt' })
    expect(aufrufe).toHaveLength(0)
  })
})
