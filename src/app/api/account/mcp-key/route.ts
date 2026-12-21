/**
 * @fileoverview Account-API: MCP-Account-Keys auflisten und anlegen (Stufe 2).
 *
 * @description
 * GET liefert die Liste der Keys des Kontos (Kennung, Name, Zeitpunkt) — nie
 * Key-Material. POST legt einen WEITEREN Key mit Namen an und gibt ihn GENAU
 * EINMAL im Klartext zurueck, zusammen mit der Server-Adresse: das ist der
 * Weg fuer Claude-Konnektoren (Web/Mobil), die Adresse und Request-Header von
 * Hand bekommen. Bestehende Keys bleiben gueltig. Der zweite Weg zum Klartext
 * ist der Download der Desktop-Erweiterung (`../mcp-extension`).
 *
 * `bereiche` (Pflicht bei `voll`, BR3): Aufgabenbereiche des Schluessels
 * (`werkzeug-bereiche.ts`, Katalog unter `./bereiche`).
 *
 * `umfang` (Pflicht): `voll` = Bruecke (Antwort wie oben); `belege` = nur
 * die Upload-Adresse fuer Sitzungsbelege aus Cloud-Sitzungen (Weg B) — die
 * Antwort nennt dann `belegUrl` und den Schluessel selbst, weil er als
 * Umgebungsvariable in die Cloud-Umgebung kommt, nicht als Header. Widerruf
 * einzelner Keys: `./[keyId]`. Account-Domaene: Auth via Clerk, Wirkung
 * haengt an der User-Email (projektweite Konvention).
 *
 * @module api/account
 */

import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import {
  createMcpAccountKey,
  listMcpAccountKeys,
  McpKeyInputError,
} from '@/lib/mcp/account-key-service'
import { requireBelegUploadUrl, requireMcpServerUrl } from '@/lib/mcp/server-url'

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

export async function GET(): Promise<NextResponse> {
  try {
    const userEmail = await requireUserEmail()
    if (userEmail instanceof NextResponse) return userEmail
    return NextResponse.json({ keys: await listMcpAccountKeys(userEmail) })
  } catch (error) {
    return failure('Liste fehlgeschlagen', error)
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const userEmail = await requireUserEmail()
    if (userEmail instanceof NextResponse) return userEmail
    const body = (await request.json().catch(() => null)) as { label?: unknown; umfang?: unknown; bereiche?: unknown } | null
    // Adressen VOR dem Anlegen: fehlt die Konfiguration, entsteht kein verwaister Key.
    const serverUrl = requireMcpServerUrl()
    const belegUrl = requireBelegUploadUrl()
    const key = await createMcpAccountKey(userEmail, body?.label, body?.umfang, body?.bereiche)
    FileLogger.info('account-mcp-key', 'Key angelegt', { userEmail, umfang: body?.umfang, bereiche: body?.bereiche })
    if (body?.umfang === 'belege') {
      return NextResponse.json({ belegUrl, schluessel: key }, { headers: { 'Cache-Control': 'no-store' } })
    }
    return NextResponse.json(
      { serverUrl, headerName: 'Authorization', headerValue: `Bearer ${key}` },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    return failure('Anlegen fehlgeschlagen', error)
  }
}
