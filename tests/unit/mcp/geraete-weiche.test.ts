/**
 * Welle H6, B3: Die Weiche der Bruecke. Echter McpServer mit Umschlag,
 * Client im Speicher; Library-Typ, Geraete, Warteschlange und Protokoll
 * sind Stummel. Geprueft: Weiterleiten nur bei helfer + Liste, sonst Web;
 * `geraet` am Schema und nur bei Buero-Libraries; kein Ausweichen;
 * `ausgefuehrtAuf` in jeder Antwort; Protokoll mit Ort.
 */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { mitGeraeteWeiche, type WeicheDienste } from '@/lib/mcp/geraete-weiche'
import type { GeraetDerPerson } from '@/lib/mcp/geraete-wahl'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { jsonResult } from '@/lib/mcp/tool-shared'

const JETZT = new Date()
const RECHNER: GeraetDerPerson = { kennung: 'aaaaaaaaaaaaaaaa', geraetName: 'Rechner', letzterKontakt: JETZT, online: true, libraries: ['buero'] }

function dienste(teil: Partial<WeicheDienste> = {}): WeicheDienste & { einstellen: ReturnType<typeof vi.fn>; protokollieren: ReturnType<typeof vi.fn> } {
  return {
    speichertyp: async (_e, id) => (id === 'buero' ? 'helfer' : 'onedrive'),
    geraete: async () => [RECHNER],
    einstellen: vi.fn(async () => 'auftrag-1'),
    warten: async () => JSON.stringify(jsonResult({ eintraege: ['vom-geraet.md'] })),
    protokollieren: vi.fn(async () => undefined),
    ...teil,
  } as WeicheDienste & { einstellen: ReturnType<typeof vi.fn>; protokollieren: ReturnType<typeof vi.fn> }
}

async function verbinde(d: WeicheDienste) {
  const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }), d)
  const amWeb = vi.fn()
  server.registerTool('ordner_listen', { inputSchema: { libraryId: z.string(), limit: z.number() } }, async (args) => {
    amWeb(args)
    return jsonResult({ eintraege: ['vom-web.md'] })
  })
  server.registerTool('twins_synchronisieren', { inputSchema: { libraryId: z.string() } }, async () => {
    throw new Error('nie erreicht')
  })
  server.registerTool('loeschen', { inputSchema: { libraryId: z.string() } }, async () => ({
    content: [{ type: 'text' as const, text: 'Fehler: Die Web-Instanz liest sie nicht selbst.' }], isError: true,
  }))
  server.registerTool('bibliotheken_auflisten', {}, async () => jsonResult([{ id: 'buero' }]))
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 't', version: '1' })
  await client.connect(b)
  const rufen = (name: string, args: Record<string, unknown>) =>
    runWithMcpUser('person@example.org', () => client.callTool({ name, arguments: args })) as Promise<{ content: Array<{ text: string }>; isError?: boolean; _meta?: Record<string, unknown> }>
  return { client, rufen, amWeb }
}

describe('Weiche: Buero-Library und Werkzeug auf der Liste', () => {
  it('stellt einen Auftrag ein (ohne geraet) und antwortet mit ausgefuehrtAuf', async () => {
    const d = dienste()
    const { rufen, amWeb } = await verbinde(d)
    const r = await rufen('ordner_listen', { libraryId: 'buero', limit: 5 })
    expect(amWeb).not.toHaveBeenCalled()
    expect(d.einstellen).toHaveBeenCalledWith({
      geraetKennung: RECHNER.kennung, userEmail: 'person@example.org', libraryId: 'buero', werkzeug: 'ordner_listen',
      argumente: { libraryId: 'buero', limit: 5 },
    })
    const antwort = JSON.parse(r.content[0].text) as Record<string, unknown>
    expect(antwort).toMatchObject({ eintraege: ['vom-geraet.md'], ausgefuehrtAuf: { geraet: 'Rechner', kennung: RECHNER.kennung } })
    expect(r._meta?.ausgefuehrtAuf).toEqual({ geraet: 'Rechner', kennung: RECHNER.kennung })
  })

  it('geraet steht am Schema der weitergeleiteten Werkzeuge, nicht an den anderen', async () => {
    const { client } = await verbinde(dienste())
    const tools = (await client.listTools()).tools
    expect(tools.find((t) => t.name === 'ordner_listen')?.inputSchema.properties).toHaveProperty('geraet')
    expect(tools.find((t) => t.name === 'twins_synchronisieren')?.inputSchema.properties).not.toHaveProperty('geraet')
  })

  it('kein Geraet online: Fehler mit Klartext, kein Auftrag, keine Ausfuehrung am Web', async () => {
    const d = dienste({ geraete: async () => [{ ...RECHNER, online: false }] })
    const { rufen, amWeb } = await verbinde(d)
    const r = await rufen('ordner_listen', { libraryId: 'buero', limit: 5 })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/Kein Gerät für die Library buero online.*letzter Kontakt/)
    expect(d.einstellen).not.toHaveBeenCalled()
    expect(amWeb).not.toHaveBeenCalled()
  })

  it('Zeitlimit des Geraets: Fehler mit Auftrags-Kennung', async () => {
    const d = dienste({ warten: async () => { throw new Error('Das Gerät hat in 50 s nicht geantwortet (Auftrag auftrag-1).') } })
    const { rufen } = await verbinde(d)
    const r = await rufen('ordner_listen', { libraryId: 'buero', limit: 5 })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/auftrag-1/)
  })

  it('Fehler des Geraets nennt das Geraet', async () => {
    const d = dienste({ warten: async () => JSON.stringify({ content: [{ type: 'text', text: 'Fehler: gesperrt' }], isError: true }) })
    const { rufen } = await verbinde(d)
    const r = await rufen('ordner_listen', { libraryId: 'buero', limit: 5 })
    expect(r.content[0].text).toBe('Fehler: gesperrt [ausgefuehrtAuf: Gerät „Rechner“ (aaaaaaaaaaaaaaaa)]')
  })
})

describe('Weiche: sonst an der Web-Instanz', () => {
  it('andere Library: wie bisher, ausgefuehrtAuf web', async () => {
    const d = dienste()
    const { rufen, amWeb } = await verbinde(d)
    const r = await rufen('ordner_listen', { libraryId: 'cloud', limit: 5 })
    expect(amWeb).toHaveBeenCalledWith({ libraryId: 'cloud', limit: 5 })
    expect(d.einstellen).not.toHaveBeenCalled()
    expect(JSON.parse(r.content[0].text)).toMatchObject({ eintraege: ['vom-web.md'], ausgefuehrtAuf: 'web' })
  })

  it('geraet bei einer anderen Library ist ein Fehler', async () => {
    const { rufen, amWeb } = await verbinde(dienste())
    const r = await rufen('ordner_listen', { libraryId: 'cloud', limit: 5, geraet: 'Rechner' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/gilt nur für Büro-Libraries/)
    expect(amWeb).not.toHaveBeenCalled()
  })

  it('Werkzeug nicht auf der Liste scheitert an einer Buero-Library laut, mit Zusatz', async () => {
    const d = dienste()
    const { rufen } = await verbinde(d)
    const r = await rufen('loeschen', { libraryId: 'buero' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/liest sie nicht selbst.*loeschen läuft bei einer Büro-Library nicht über das Gerät/)
    expect(d.einstellen).not.toHaveBeenCalled()
  })

  it('Listen bleiben Listen; der Ort steht in _meta', async () => {
    const { rufen } = await verbinde(dienste())
    const r = await rufen('bibliotheken_auflisten', {})
    expect(JSON.parse(r.content[0].text)).toEqual([{ id: 'buero' }])
    expect(r._meta?.ausgefuehrtAuf).toBe('web')
  })
})

describe('B7: Begruendung weitergeleiteter Aufrufe', () => {
  it('schreibt die Web-Instanz ins Protokoll, mit ausgefuehrtAuf', async () => {
    const d = dienste()
    const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }), d)
    server.registerTool('datei_lesen', { inputSchema: { libraryId: z.string(), begruendung: z.string() } }, async () => jsonResult({}))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const client = new Client({ name: 't', version: '1' })
    await client.connect(b)
    await runWithMcpUser('person@example.org', () => client.callTool({ name: 'datei_lesen', arguments: { libraryId: 'buero', begruendung: 'Prüffall H6' } }))
    expect(d.protokollieren).toHaveBeenCalledWith(expect.objectContaining({
      werkzeug: 'datei_lesen', libraryId: 'buero', begruendung: 'Prüffall H6', status: 'ok',
      ausgefuehrtAuf: 'Gerät „Rechner“ (aaaaaaaaaaaaaaaa)',
    }))
  })
})
