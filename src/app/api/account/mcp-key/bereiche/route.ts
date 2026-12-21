/**
 * @fileoverview Account-API: Katalog der Aufgabenbereiche fuer MCP-Schluessel (BR3).
 *
 * @description
 * GET liefert je Bereich „darf …“, „schlimmstenfalls …“ und die Werkzeuge
 * im Klartext, dazu die Zuschnitte und die Vorgabe (Redaktion). Dieselbe
 * Quelle wie Bruecke und `bruecke_info` (`werkzeug-bereiche.ts`). Keine
 * persoenlichen Daten; Anmeldung trotzdem Pflicht wie die Nachbar-Routen.
 *
 * @module api/account
 */

import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { bereichsKatalog } from '@/lib/mcp/bereichs-katalog'

export async function GET(): Promise<NextResponse> {
  try {
    const { userId } = await auth()
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    return NextResponse.json(bereichsKatalog())
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Interner Fehler'
    FileLogger.error('account-mcp-key', 'Bereichs-Katalog fehlgeschlagen', { error: message })
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
