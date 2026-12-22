/**
 * @fileoverview BR1 (Vorhaben 5): Die Weiche prueft die Stufe jedes Werkzeugs
 * an JEDER genannten Library, nicht nur bei Buero-Libraries, und laesst ohne
 * Stufe nichts ausfuehren.
 */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { mitGeraeteWeiche, type WeicheDienste } from '@/lib/mcp/geraete-weiche'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { jsonResult } from '@/lib/mcp/tool-shared'
import type { LibraryStufe } from '@/lib/mcp/werkzeug-rechte'

type Frage = [string, LibraryStufe]

async function aufbau(darf: LibraryStufe[]) {
  const gefragt: Frage[] = []
  const d: WeicheDienste = {
    speichertyp: async (_e, libraryId, stufe, werkzeug) => {
      gefragt.push([libraryId, stufe])
      if (!darf.includes(stufe)) throw new Error(`${werkzeug} braucht die Stufe ${stufe}.`)
      return 'onedrive'
    },
    geraete: async () => [],
    einstellen: vi.fn(async () => 'auftrag'),
    warten: async () => JSON.stringify(jsonResult({})),
    protokollieren: vi.fn(async () => undefined),
  }
  const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }), d)
  const ausgefuehrt = vi.fn(async () => jsonResult({ ok: true }))
  server.registerTool('loeschen', { inputSchema: { libraryId: z.string() } }, ausgefuehrt)
  server.registerTool('konfiguration_setzen', { inputSchema: { libraryId: z.string() } }, ausgefuehrt)
  server.registerTool('familie_uebergeben', { inputSchema: { vonLibraryId: z.string(), nachLibraryId: z.string() } }, ausgefuehrt)
  server.registerTool('quelle_suchen', { inputSchema: { vonLibraryId: z.string().optional(), dateiname: z.string().optional() } }, ausgefuehrt)
  server.registerTool('bibliotheken_auflisten', {}, ausgefuehrt)
  server.registerTool('dokumente_auflisten', { inputSchema: { libraryId: z.string() } }, ausgefuehrt)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 't', version: '1' })
  await client.connect(b)
  const rufen = (name: string, args: Record<string, unknown> = {}) =>
    runWithMcpUser('person@example.org', () => client.callTool({ name, arguments: args })) as Promise<{ content: Array<{ text: string }>; isError?: boolean }>
  return { rufen, gefragt, ausgefuehrt, client }
}

describe('Stufe an jeder Library (BR1)', () => {
  it('Leserin: lesen geht, loeschen wird mit Klartext abgelehnt und nicht ausgefuehrt', async () => {
    const { rufen, gefragt, ausgefuehrt } = await aufbau(['lesen'])
    expect((await rufen('dokumente_auflisten', { libraryId: 'web' })).isError).toBeFalsy()
    const r = await rufen('loeschen', { libraryId: 'web' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/loeschen braucht die Stufe mitgestalten/)
    expect(r.content[0].text).not.toMatch(/Büro-Library/)
    expect(gefragt).toEqual([['web', 'lesen'], ['web', 'mitgestalten']])
    expect(ausgefuehrt).toHaveBeenCalledTimes(1)
  })

  it('Co-Creator: loeschen geht, konfiguration_setzen verlangt einrichten', async () => {
    const { rufen, ausgefuehrt } = await aufbau(['lesen', 'mitgestalten'])
    expect((await rufen('loeschen', { libraryId: 'web' })).isError).toBeFalsy()
    const r = await rufen('konfiguration_setzen', { libraryId: 'web' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/Stufe einrichten/)
    expect(ausgefuehrt).toHaveBeenCalledTimes(1)
  })

  it('beide Libraries eines Aufrufs werden geprueft', async () => {
    const { rufen, gefragt } = await aufbau(['lesen', 'mitgestalten', 'einrichten', 'owner'])
    await rufen('familie_uebergeben', { vonLibraryId: 'a', nachLibraryId: 'b' })
    // BR7: Kopie aus dem Ich- in den Wir-Raum ist Mitreden; verwerfen prueft der Service zusaetzlich auf owner.
    expect(gefragt).toEqual([['a', 'mitgestalten'], ['b', 'mitgestalten']])
  })

  it('person-Werkzeuge: ohne Library keine Frage, mit Library-Feld Lesen', async () => {
    const { rufen, gefragt } = await aufbau(['lesen'])
    await rufen('bibliotheken_auflisten')
    await rufen('quelle_suchen', { dateiname: 'x.pdf' })
    expect(gefragt).toEqual([])
    await rufen('quelle_suchen', { vonLibraryId: 'a' })
    expect(gefragt).toEqual([['a', 'lesen']])
  })

  it('tools/list traegt die Annotationen aus der Tabelle', async () => {
    const { client } = await aufbau(['lesen'])
    const { tools } = await client.listTools()
    const loeschen = tools.find((t) => t.name === 'loeschen')
    expect(loeschen?.annotations).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false })
  })
})

describe('Registrieren scheitert laut', () => {
  it('ohne Eintrag in WERKZEUG_RECHTE', () => {
    const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }))
    expect(() => server.registerTool('gibt_es_nicht', {}, async () => jsonResult({}))).toThrow(/keinen Eintrag in WERKZEUG_RECHTE/)
  })

  it('mit eigenen Annotationen in der Werkzeug-Datei', () => {
    const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }))
    expect(() => server.registerTool('stat', { annotations: { readOnlyHint: true } }, async () => jsonResult({}))).toThrow(/stehen zentral/)
  })
})
