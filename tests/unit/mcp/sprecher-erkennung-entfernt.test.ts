/**
 * Werkzeugsatz 2.99.0: `sprecherErkennung` ist aus quelle_erschliessen,
 * webseite_erschliessen und playlist_erschliessen entfernt. Die Schemas sind
 * strikt — ein Aufruf, der den Parameter noch sendet, ist ein Schemafehler
 * und laeuft nicht still als Standard-Transkription durch.
 */
import { describe, it, expect } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registerErschliessenTools } from '@/lib/mcp/tools-erschliessen'
import { registerWebseiteTool } from '@/lib/mcp/tools-webseite'
import { registerPlaylistTool } from '@/lib/mcp/tools-playlist'

interface Pruefbar {
  safeParse(eingabe: unknown): { success: boolean; error?: { message: string } }
}

function schemas(): Map<string, Pruefbar> {
  const gesammelt = new Map<string, Pruefbar>()
  const server = {
    registerTool: (name: string, config: { inputSchema: Pruefbar }) => { gesammelt.set(name, config.inputSchema) },
  } as unknown as McpServer
  registerErschliessenTools(server)
  registerWebseiteTool(server)
  registerPlaylistTool(server)
  return gesammelt
}

const GUELTIG: Record<string, Record<string, unknown>> = {
  quelle_erschliessen: { libraryId: 'lib-1', sourceId: 'src-1', kontext: 'Vortrag', begriffe: ['Caritas'], begruendung: 'Test' },
  webseite_erschliessen: { libraryId: 'lib-1', url: 'https://example.org/a', dateiname: 'A.md', ordner: 'Presse', kontext: 'Interview', begruendung: 'Test' },
  playlist_erschliessen: { libraryId: 'lib-1', url: 'https://example.org/playlist', begruendung: 'Test' },
}

describe('sprecherErkennung ist entfernt (2.99.0)', () => {
  const alle = schemas()

  it.each(Object.keys(GUELTIG))('%s: gueltiger Aufruf ohne den Parameter geht durch', (name) => {
    const ergebnis = alle.get(name)?.safeParse(GUELTIG[name])
    expect(ergebnis?.error?.message).toBeUndefined()
    expect(ergebnis?.success).toBe(true)
  })

  it.each(Object.keys(GUELTIG))('%s: ein Aufruf mit sprecherErkennung ist ein Schemafehler', (name) => {
    const ergebnis = alle.get(name)?.safeParse({ ...GUELTIG[name], sprecherErkennung: true })
    expect(ergebnis?.success).toBe(false)
    expect(ergebnis?.error?.message).toContain('sprecherErkennung')
  })
})
