/**
 * Welle H6, B4: eine Runde des Abholers. Abholen mit Geraete-Schluessel und
 * gemeldeten Libraries, Auftrag ausfuehren, Ergebnis zurueck. Ausfuehrung
 * und Netz sind Stummel; der Schluessel geht nur als Kopf an die Web-Instanz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ausgefuehrt = vi.hoisted(() => [] as unknown[])
vi.mock('@/lib/verbindung/bruecken-ausfuehrung', () => ({
  fuehreAuftragAus: async (a: unknown) => { ausgefuehrt.push(a); return { content: [{ type: 'text', text: '{"ok":true}' }] } },
}))
const verbindung = vi.hoisted(() => ({ wert: null as unknown }))
vi.mock('@/lib/verbindung/fern-client', () => ({ aktuelleVerbindung: async () => verbindung.wert }))
vi.mock('@/lib/verbindung/datenort-merken', () => ({
  gemerkteLibraries: async () => ({ adresse: 'https://web.example.org', libraries: [{ id: 'buero' }, { id: 'andere' }] }),
}))
vi.mock('@/lib/verbindung/helfer-ordner', () => ({ dateienHier: (l: { id: string }) => l.id === 'buero' }))

import { einmalAbholen, starteBrueckenAbholer } from '@/lib/verbindung/bruecken-abholer'

const SCHLUESSEL = `ksg_${'a'.repeat(64)}`
const AUFTRAG = { auftragId: 'a1', libraryId: 'buero', werkzeug: 'ordner_listen', argumente: { libraryId: 'buero', limit: 5 } }
let anfragen: Array<{ url: string; kopf: string | null; inhalt: unknown }>

function stummel(antworten: Array<Response | Error>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    anfragen.push({ url, kopf: new Headers(init.headers).get('authorization'), inhalt: JSON.parse(String(init.body)) })
    const naechste = antworten.shift()
    if (!naechste) throw new Error('keine Antwort mehr')
    if (naechste instanceof Error) throw naechste
    return naechste
  }))
}

beforeEach(() => {
  anfragen = []
  ausgefuehrt.length = 0
  verbindung.wert = { adresse: 'https://web.example.org', schluessel: SCHLUESSEL }
})
afterEach(() => vi.unstubAllGlobals())

describe('einmalAbholen', () => {
  it('ohne Verbindung: nichts', async () => {
    verbindung.wert = null
    stummel([])
    expect(await einmalAbholen()).toBe('ohne-verbindung')
    expect(anfragen).toHaveLength(0)
  })

  it('holt ab, meldet nur Libraries mit gepruefem Ordner, fuehrt aus und antwortet', async () => {
    stummel([Response.json({ auftrag: AUFTRAG }), Response.json({ angenommen: true })])
    expect(await einmalAbholen()).toBe('erledigt')
    expect(anfragen[0]).toEqual({ url: 'https://web.example.org/api/geraete/bruecke/abholen', kopf: `Bearer ${SCHLUESSEL}`, inhalt: { libraries: ['buero'] } })
    expect(ausgefuehrt).toEqual([AUFTRAG])
    expect(anfragen[1]).toMatchObject({ url: 'https://web.example.org/api/geraete/bruecke/antwort', inhalt: { auftragId: 'a1', ergebnis: { content: [{ text: '{"ok":true}' }] } } })
    expect(JSON.stringify(anfragen.map((a) => a.inhalt))).not.toContain(SCHLUESSEL)
  })

  it('kein Auftrag: leer; abgelehnt: 401; nicht erreichbar; Fehler', async () => {
    stummel([Response.json({ auftrag: null })])
    expect(await einmalAbholen()).toBe('leer')
    stummel([new Response('{}', { status: 401 })])
    expect(await einmalAbholen()).toBe('abgelehnt')
    stummel([new Error('netz weg')])
    expect(await einmalAbholen()).toBe('nicht-erreichbar')
    stummel([new Response('{}', { status: 404 })])
    expect(await einmalAbholen()).toBe('fehler')
    expect(ausgefuehrt).toHaveLength(0)
  })
})

describe('starteBrueckenAbholer', () => {
  it('startet an der Web-Instanz (ohne Geraete-Bruecke) nicht', () => {
    expect(starteBrueckenAbholer()).toBe(false)
  })
})
