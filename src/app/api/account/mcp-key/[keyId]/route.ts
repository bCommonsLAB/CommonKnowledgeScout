/**
 * @fileoverview Account-API: EINEN MCP-Account-Key widerrufen oder seine Bereiche aendern.
 *
 * @description
 * DELETE entfernt den Key mit dieser Kennung aus dem Konto des eingeloggten
 * Users — die zugehoerige Verbindung verliert den Zugang beim naechsten
 * Aufruf, alle anderen Keys bleiben gueltig. Die Kennung ist der Anfang des
 * Key-Hashes (aus der Liste von `../route.ts`), kein Geheimnis.
 *
 * PATCH `{ bereiche }` (BR3) aendert die Aufgabenbereiche eines vollen
 * Schluessels, ohne ihn neu auszugeben; wirkt ab der naechsten Anfrage.
 *
 * @module api/account
 */

import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { McpKeyInputError, revokeMcpAccountKey, setMcpAccountKeyBereiche } from '@/lib/mcp/account-key-service'

async function requireUserEmail(): Promise<string | NextResponse> {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
  if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })
  return userEmail
}

function failure(scope: string, error: unknown): NextResponse {
  const message = error instanceof Error ? error.message : 'Interner Fehler'
  if (error instanceof McpKeyInputError) return NextResponse.json({ error: message }, { status: 400 })
  FileLogger.error('account-mcp-key', scope, { error: message })
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ keyId: string }> },
): Promise<NextResponse> {
  try {
    const { keyId } = await params
    const userEmail = await requireUserEmail()
    if (userEmail instanceof NextResponse) return userEmail
    const body = (await request.json().catch(() => null)) as { bereiche?: unknown } | null
    const geaendert = await setMcpAccountKeyBereiche(userEmail, keyId, body?.bereiche)
    if (!geaendert) return NextResponse.json({ error: 'Schlüssel nicht gefunden' }, { status: 404 })
    FileLogger.info('account-mcp-key', 'Bereiche geaendert', { userEmail, keyId, bereiche: body?.bereiche })
    return NextResponse.json({ geaendert: true })
  } catch (error) {
    return failure('Bereiche aendern fehlgeschlagen', error)
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ keyId: string }> },
): Promise<NextResponse> {
  try {
    const { keyId } = await params
    const userEmail = await requireUserEmail()
    if (userEmail instanceof NextResponse) return userEmail
    const revoked = await revokeMcpAccountKey(userEmail, keyId)
    if (!revoked) return NextResponse.json({ error: 'Schlüssel nicht gefunden' }, { status: 404 })
    FileLogger.info('account-mcp-key', 'Key widerrufen', { userEmail, keyId })
    return NextResponse.json({ revoked: true })
  } catch (error) {
    return failure('Widerruf fehlgeschlagen', error)
  }
}
