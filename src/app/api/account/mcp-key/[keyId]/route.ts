/**
 * @fileoverview Account-API: EINEN MCP-Account-Key widerrufen.
 *
 * @description
 * DELETE entfernt den Key mit dieser Kennung aus dem Konto des eingeloggten
 * Users — die zugehoerige Verbindung verliert den Zugang beim naechsten
 * Aufruf, alle anderen Keys bleiben gueltig. Die Kennung ist der Anfang des
 * Key-Hashes (aus der Liste von `../route.ts`), kein Geheimnis.
 *
 * @module api/account
 */

import { NextResponse } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { FileLogger } from '@/lib/debug/logger'
import { McpKeyInputError, revokeMcpAccountKey } from '@/lib/mcp/account-key-service'

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ keyId: string }> },
): Promise<NextResponse> {
  try {
    const { userId } = await auth()
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })

    const { keyId } = await params
    const revoked = await revokeMcpAccountKey(userEmail, keyId)
    if (!revoked) return NextResponse.json({ error: 'Schlüssel nicht gefunden' }, { status: 404 })
    FileLogger.info('account-mcp-key', 'Key widerrufen', { userEmail, keyId })
    return NextResponse.json({ revoked: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Interner Fehler'
    if (error instanceof McpKeyInputError) return NextResponse.json({ error: message }, { status: 400 })
    FileLogger.error('account-mcp-key', 'Widerruf fehlgeschlagen', { error: message })
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
