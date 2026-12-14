/**
 * @fileoverview Account-API: fertige Desktop-Erweiterung (.mcpb) herunterladen.
 *
 * @description
 * POST legt einen WEITEREN MCP-Account-Key mit Namen an und antwortet mit
 * dem fertigen Erweiterungs-Bundle (ZIP: manifest.json + server/proxy.js aus
 * `extensions/knowledgescout/`), in dem Server-URL und Key BEREITS eingesetzt
 * sind — installierbar ueber Claude-Einstellungen → Erweiterungen, ohne
 * Konfigurieren-Dialog. Anlegen + Download sind EIN Schritt, weil der
 * Klartext-Key nur in diesem Moment existiert (Speicher: nur der Hash).
 * Frueher heruntergeladene Bundles und Konnektoren bleiben gueltig, bis ihr
 * Key auf der Konto-Seite widerrufen wird.
 *
 * @module api/account
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import JSZip from 'jszip'
import { FileLogger } from '@/lib/debug/logger'
import { createMcpAccountKey, McpKeyInputError } from '@/lib/mcp/account-key-service'
import { mcpServerUrlDerAnfrage } from '@/lib/mcp/server-url'

const EXTENSION_DIR = path.join(process.cwd(), 'extensions', 'knowledgescout')

/** Repo-Manifest mit eingesetzten Werten: mcp_config fest, user_config entfaellt. */
function bakeManifest(rawManifest: string, serverUrl: string, apiKey: string): string {
  const manifest = JSON.parse(rawManifest) as Record<string, unknown> & {
    server?: { mcp_config?: { args?: string[] } }
  }
  if (!manifest.server?.mcp_config?.args) {
    throw new Error('Erweiterungs-Manifest unerwartet — server.mcp_config.args fehlt')
  }
  manifest.server.mcp_config.args = ['${__dirname}/server/proxy.js', serverUrl, apiKey]
  delete manifest.user_config
  return JSON.stringify(manifest, null, 2)
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { userId } = await auth()
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })

    const body = (await request.json().catch(() => null)) as { label?: unknown } | null
    // Die Erweiterung zeigt auf die Domaene, von der sie abgeholt wird (mehrere Tueren, 14.12.2026).
    const serverUrl = mcpServerUrlDerAnfrage(request)
    const [rawManifest, proxySource] = await Promise.all([
      readFile(path.join(EXTENSION_DIR, 'manifest.json'), 'utf-8'),
      readFile(path.join(EXTENSION_DIR, 'server', 'proxy.js'), 'utf-8'),
    ])

    // Key erst NACH dem Einsammeln der Bundle-Teile — scheitert das Lesen,
    // entsteht kein verwaister Key.
    // Die Erweiterung ist die volle Bruecke — Beleg-Schluessel gibt es nur ueber ../mcp-key.
    const apiKey = await createMcpAccountKey(userEmail, body?.label, 'voll')

    const zip = new JSZip()
    zip.file('manifest.json', bakeManifest(rawManifest, serverUrl, apiKey))
    zip.file('server/proxy.js', proxySource)
    const bundle = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })

    FileLogger.info('account-mcp-extension', 'Erweiterung erzeugt (Key angelegt)', { userEmail })
    return new NextResponse(new Uint8Array(bundle), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="knowledgescout.mcpb"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    if (error instanceof McpKeyInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    FileLogger.error('account-mcp-extension', 'Download fehlgeschlagen', {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Interner Fehler' },
      { status: 500 },
    )
  }
}
