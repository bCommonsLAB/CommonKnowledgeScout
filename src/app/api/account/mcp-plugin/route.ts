/**
 * @fileoverview Account-API: fertiges Claude-Plugin (.zip) herunterladen.
 *
 * @description
 * POST legt einen WEITEREN MCP-Account-Key mit Namen an und antwortet mit
 * einem Plugin-Archiv (`plugin-paket.ts`), in dem Server-URL und Key schon
 * eingesetzt sind. Anlegen + Download sind EIN Schritt, weil der Klartext-Key
 * nur in diesem Moment existiert (Speicher: nur der Hash). Loest die
 * Desktop-Erweiterung (.mcpb) ab; frueher installierte Erweiterungen bleiben
 * gueltig, bis ihr Key auf der Konto-Seite widerrufen wird.
 *
 * @module api/account
 */

import { NextResponse } from 'next/server'
import JSZip from 'jszip'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { createMcpAccountKey, McpKeyInputError } from '@/lib/mcp/account-key-service'
import { pluginDateien } from '@/lib/mcp/plugin-paket'
import { requireMcpServerUrl } from '@/lib/mcp/server-url'
import { TOOLSET_VERSION } from '@/lib/mcp/tools-info'

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { userId } = await auth()
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })

    const body = (await request.json().catch(() => null)) as { label?: unknown; bereiche?: unknown } | null
    // Adresse VOR dem Anlegen: fehlt die Konfiguration, entsteht kein verwaister Key.
    const serverUrl = requireMcpServerUrl()
    // Das Plugin ist die volle Bruecke; Beleg-Schluessel gibt es nur ueber ../mcp-key.
    const apiKey = await createMcpAccountKey(userEmail, body?.label, 'voll', body?.bereiche)

    const zip = new JSZip()
    for (const [pfad, inhalt] of Object.entries(pluginDateien({ serverUrl, apiKey, version: TOOLSET_VERSION }))) {
      zip.file(pfad, inhalt)
    }
    const archiv = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })

    FileLogger.info('account-mcp-plugin', 'Plugin erzeugt (Key angelegt)', { userEmail })
    return new NextResponse(new Uint8Array(archiv), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="knowledgescout-plugin.zip"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Interner Fehler'
    if (error instanceof McpKeyInputError) return NextResponse.json({ error: message }, { status: 400 })
    FileLogger.error('account-mcp-plugin', 'Download fehlgeschlagen', { error: message })
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
