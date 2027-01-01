/**
 * @fileoverview Claude-Plugin mit eingesetzter Verbindung zur Bruecke.
 *
 * Aufbau nach der Plugin-Referenz (code.claude.com/docs/en/plugins-reference,
 * geprueft 31.12.2026): `.claude-plugin/plugin.json` und `.mcp.json` an der
 * Wurzel, darin ein HTTP-Server mit festem Request-Header. Kein lokaler Proxy.
 *
 * ACHTUNG: `.mcp.json` traegt den persoenlichen Schluessel im Klartext. Das
 * Paket ist fuer genau eine Person; die Oberflaeche warnt vor dem Teilen.
 *
 * Die Namen sind kurz, weil Claude Code sie jedem Werkzeugnamen voranstellt
 * (`mcp__plugin_<plugin>_<server>__<werkzeug>`).
 *
 * @module mcp
 */

export const PLUGIN_NAME = 'knowledgescout'
export const PLUGIN_SERVER_NAME = 'ks'

/** Dateien des Pakets: Pfad im Archiv → Inhalt. */
export function pluginDateien(args: { serverUrl: string; apiKey: string; version: string }): Record<string, string> {
  const host = new URL(args.serverUrl).host
  const manifest = {
    name: PLUGIN_NAME,
    version: args.version,
    description: `Verbindet Claude mit deinen KnowledgeScout-Bibliotheken auf ${host}. Enthält einen persönlichen Schlüssel, nicht weitergeben.`,
    author: { name: 'bCommonsLAB' },
  }
  const mcp = {
    mcpServers: {
      [PLUGIN_SERVER_NAME]: {
        type: 'http',
        url: args.serverUrl,
        headers: { Authorization: `Bearer ${args.apiKey}` },
      },
    },
  }
  return {
    '.claude-plugin/plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    '.mcp.json': `${JSON.stringify(mcp, null, 2)}\n`,
  }
}
