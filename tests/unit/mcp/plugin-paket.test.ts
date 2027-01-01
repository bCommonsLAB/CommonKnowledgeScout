/**
 * @fileoverview Aufbau des Claude-Plugins: Manifest und Verbindung liegen dort,
 * wo der Upload-Dialog von Claude sie verlangt.
 */
import { describe, expect, it } from 'vitest'
import { PLUGIN_NAME, PLUGIN_SERVER_NAME, pluginDateien } from '@/lib/mcp/plugin-paket'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'

const dateien = pluginDateien({ serverUrl: 'https://ks.example.org/api/mcp/mcp', apiKey: 'ksm_test', version: '1.2.3' })

describe('pluginDateien', () => {
  it('Manifest unter .claude-plugin mit gueltigem Namen, ohne Schluessel', () => {
    const manifest = JSON.parse(dateien['.claude-plugin/plugin.json'])
    expect(manifest).toMatchObject({ version: '1.2.3', author: { name: 'bCommonsLAB' } })
    expect(manifest.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(dateien['.claude-plugin/plugin.json']).not.toContain('ksm_test')
  })

  it('.mcp.json: HTTP-Server mit Adresse und Bearer-Header', () => {
    expect(JSON.parse(dateien['.mcp.json'])).toEqual({
      mcpServers: { [PLUGIN_SERVER_NAME]: { type: 'http', url: 'https://ks.example.org/api/mcp/mcp', headers: { Authorization: 'Bearer ksm_test' } } },
    })
  })

  it('Werkzeugnamen bleiben mit dem Praefix von Claude Code unter 64 Zeichen', () => {
    const zuLang = [...WERKZEUG_RECHTE.keys()].filter((n) => `mcp__plugin_${PLUGIN_NAME}_${PLUGIN_SERVER_NAME}__${n}`.length > 64)
    expect(zuLang).toEqual([])
  })
})
