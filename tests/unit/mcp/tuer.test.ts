/**
 * 14.12.2026: Jede Antwort der Bruecke nennt ihre Tuer (Host der Anfrage).
 * Geprueft: Host aus x-forwarded-host / host / URL; Feld, _meta und
 * Fehlertext; die Weiche traegt die Tuer bei Web, Geraet und Fehler ein;
 * ohne Tuer im Kontext bleibt die Antwort unveraendert.
 */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { mitGeraeteWeiche, type WeicheDienste } from '@/lib/mcp/geraete-weiche'
import { currentMcpTuer, runWithMcpUser } from '@/lib/mcp/request-context'
import { jsonResult } from '@/lib/mcp/tool-shared'
import { mitTuer, tuerAusAnfrage, tuerHinweis } from '@/lib/mcp/tuer'

describe('tuerAusAnfrage', () => {
  it('nimmt x-forwarded-host vor host, ersten Eintrag, klein geschrieben', () => {
    const r = new Request('http://intern:3000/api/mcp/mcp', {
      headers: { 'x-forwarded-host': 'Zweite-Tuer.Example.ORG, proxy.intern', host: 'intern:3000' },
    })
    expect(tuerAusAnfrage(r)).toBe('zweite-tuer.example.org')
  })

  it('ohne Proxy-Kopf: host-Kopf, sonst Host der URL', () => {
    expect(tuerAusAnfrage(new Request('http://x/api', { headers: { host: 'knowledgescout.org' } }))).toBe('knowledgescout.org')
    expect(tuerAusAnfrage(new Request('http://localhost:3000/api/mcp/mcp'))).toBe('localhost:3000')
  })

  it('der Hinweis des Servers nennt die Tuer', () => {
    expect(tuerHinweis('knowledgescout.org')).toContain('Tuer knowledgescout.org')
  })
})

describe('mitTuer', () => {
  it('JSON-Objekt: Feld tuer und _meta.tuer', () => {
    const r = mitTuer(jsonResult({ a: 1 }), 'knowledgescout.org')
    expect(JSON.parse(r.content[0].text as string)).toEqual({ a: 1, tuer: 'knowledgescout.org' })
    expect(r._meta?.tuer).toBe('knowledgescout.org')
  })

  it('Liste bleibt Liste, Tuer nur in _meta', () => {
    const r = mitTuer(jsonResult([1, 2]), 'knowledgescout.org')
    expect(JSON.parse(r.content[0].text as string)).toEqual([1, 2])
    expect(r._meta?.tuer).toBe('knowledgescout.org')
  })

  it('Fehler: Zusatz im Text', () => {
    const r = mitTuer({ content: [{ type: 'text', text: 'Fehler: x' }], isError: true }, 'a.example')
    expect(r.content[0].text).toBe('Fehler: x [Tür: a.example]')
  })
})

describe('request-context: Tuer', () => {
  it('liefert die gesetzte Tuer, ohne Tuer null', () => {
    expect(runWithMcpUser('p@example.org', () => currentMcpTuer(), 'a.example')).toBe('a.example')
    expect(runWithMcpUser('p@example.org', () => currentMcpTuer())).toBeNull()
  })

  it('leere Tuer ist ein Fehler', () => {
    expect(() => runWithMcpUser('p@example.org', () => 1, '  ')).toThrow(/tuer ist leer/)
  })
})

const DIENSTE: WeicheDienste = {
  speichertyp: async (_e, id) => (id === 'buero' ? 'helfer' : 'onedrive'),
  geraete: async () => [{ kennung: 'aaaaaaaaaaaaaaaa', geraetName: 'Rechner', letzterKontakt: new Date(), online: true, libraries: ['buero'] }],
  einstellen: async () => 'auftrag-1',
  warten: async () => JSON.stringify(jsonResult({ eintraege: ['vom-geraet.md'] })),
  protokollieren: async () => undefined,
}

async function verbinde() {
  const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }), DIENSTE)
  server.registerTool('ordner_listen', { inputSchema: { libraryId: z.string() } }, async () => jsonResult({ eintraege: ['vom-web.md'] }))
  server.registerTool('bruecke_info', {}, async () => jsonResult({ toolsetVersion: 'x' }))
  server.registerTool('loeschen', { inputSchema: { libraryId: z.string() } }, async () => {
    throw new Error('kaputt')
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 't', version: '1' })
  await client.connect(b)
  return (name: string, args: Record<string, unknown>, tuer?: string) =>
    runWithMcpUser('person@example.org', () => client.callTool({ name, arguments: args }), tuer) as Promise<{
      content: Array<{ text: string }>; isError?: boolean; _meta?: Record<string, unknown>
    }>
}

describe('Weiche traegt die Tuer ein', () => {
  it('Werkzeug am Web', async () => {
    const rufen = await verbinde()
    const r = await rufen('bruecke_info', {}, 'zweite-tuer.example.org')
    expect(JSON.parse(r.content[0].text)).toMatchObject({ toolsetVersion: 'x', ausgefuehrtAuf: 'web', tuer: 'zweite-tuer.example.org' })
  })

  it('Werkzeug ueber das Geraet: Tuer ist die Web-Instanz, durch die der Auftrag kam', async () => {
    const rufen = await verbinde()
    const r = await rufen('ordner_listen', { libraryId: 'buero' }, 'knowledgescout.org')
    expect(JSON.parse(r.content[0].text)).toMatchObject({ eintraege: ['vom-geraet.md'], tuer: 'knowledgescout.org' })
    expect(r._meta?.tuer).toBe('knowledgescout.org')
  })

  it('Fehler nennt die Tuer im Text', async () => {
    const rufen = await verbinde()
    const r = await rufen('loeschen', { libraryId: 'web' }, 'knowledgescout.org')
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain('[Tür: knowledgescout.org]')
  })

  it('ohne Tuer im Kontext kein Feld tuer', async () => {
    const rufen = await verbinde()
    const r = await rufen('bruecke_info', {})
    expect(JSON.parse(r.content[0].text)).not.toHaveProperty('tuer')
  })
})
