/**
 * Welle H6b: Die Weiche prueft das Recht des Werkzeugs VOR dem Weiterleiten
 * (Lesen oder Mitgestalten, E22). `job_status` ohne `libraryId` laeuft an der
 * Web-Instanz; `geraet` ohne `libraryId` ist ein Fehler. Das Protokoll eines
 * weitergeleiteten Aufrufs traegt die Quelle.
 */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { mitGeraeteWeiche, type WeicheDienste } from '@/lib/mcp/geraete-weiche'
import type { GeraeteRecht } from '@/lib/mcp/geraete-werkzeuge'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { jsonResult } from '@/lib/mcp/tool-shared'

const RECHNER = { kennung: 'aaaaaaaaaaaaaaaa', geraetName: 'Rechner', letzterKontakt: new Date(), online: true, libraries: ['buero'] }

async function aufbau(darf: GeraeteRecht[]) {
  const gefragt: GeraeteRecht[] = []
  const einstellen = vi.fn(async () => 'auftrag-1')
  const protokollieren = vi.fn(async () => undefined)
  const d: WeicheDienste = {
    speichertyp: async (_e, _id, recht) => {
      gefragt.push(recht)
      if (!darf.includes(recht)) throw new Error('Mitgestalten ist Besitzerin und Co-Creators vorbehalten.')
      return 'helfer'
    },
    geraete: async () => [RECHNER],
    einstellen,
    warten: async () => JSON.stringify(jsonResult({ ok: true })),
    protokollieren,
  }
  const server = mitGeraeteWeiche(new McpServer({ name: 't', version: '1' }), d)
  const amWeb = vi.fn(async () => jsonResult({ status: 'unbekannt' }))
  server.registerTool('datei_schreiben', { inputSchema: { libraryId: z.string(), sourceId: z.string().optional(), begruendung: z.string() } }, async () => jsonResult({}))
  server.registerTool('job_status', { inputSchema: { jobId: z.string(), libraryId: z.string().optional() } }, amWeb)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 't', version: '1' })
  await client.connect(b)
  const rufen = (name: string, args: Record<string, unknown>) =>
    runWithMcpUser('person@example.org', () => client.callTool({ name, arguments: args })) as Promise<{ content: Array<{ text: string }>; isError?: boolean }>
  return { rufen, gefragt, einstellen, protokollieren, amWeb }
}

describe('Recht vor dem Weiterleiten', () => {
  it('schreibendes Werkzeug verlangt Mitgestalten; ohne Recht kein Auftrag', async () => {
    const { rufen, gefragt, einstellen } = await aufbau(['lesen'])
    const r = await rufen('datei_schreiben', { libraryId: 'buero', begruendung: 'Test' })
    expect(gefragt).toEqual(['mitgestalten'])
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/Co-Creators vorbehalten/)
    expect(einstellen).not.toHaveBeenCalled()
  })

  it('mit Recht: weitergeleitet, Protokoll mit Quelle und Ort', async () => {
    const { rufen, einstellen, protokollieren } = await aufbau(['lesen', 'mitgestalten'])
    await rufen('datei_schreiben', { libraryId: 'buero', sourceId: 'q1', begruendung: 'Prüffall H6b' })
    expect(einstellen).toHaveBeenCalledTimes(1)
    expect(protokollieren).toHaveBeenCalledWith(expect.objectContaining({ sourceId: 'q1', ausgefuehrtAuf: 'Gerät „Rechner“ (aaaaaaaaaaaaaaaa)' }))
  })

  it('job_status verlangt Lesen und geht mit libraryId ans Geraet', async () => {
    const { rufen, gefragt, einstellen } = await aufbau(['lesen'])
    await rufen('job_status', { jobId: 'j1', libraryId: 'buero' })
    expect(gefragt).toEqual(['lesen'])
    expect(einstellen).toHaveBeenCalledWith(expect.objectContaining({ werkzeug: 'job_status', argumente: { jobId: 'j1', libraryId: 'buero' } }))
  })
})

describe('job_status ohne libraryId', () => {
  it('laeuft an der Web-Instanz, ohne Rechte-Frage und ohne Auftrag', async () => {
    const { rufen, gefragt, einstellen, amWeb } = await aufbau(['lesen'])
    await rufen('job_status', { jobId: 'j1' })
    expect(amWeb).toHaveBeenCalledTimes(1)
    expect(gefragt).toEqual([])
    expect(einstellen).not.toHaveBeenCalled()
  })

  it('geraet ohne libraryId ist ein Fehler', async () => {
    const { rufen, amWeb } = await aufbau(['lesen'])
    const r = await rufen('job_status', { jobId: 'j1', geraet: 'Rechner' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/geraet braucht libraryId/)
    expect(amWeb).not.toHaveBeenCalled()
  })
})
