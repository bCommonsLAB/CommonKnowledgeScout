/**
 * @fileoverview `POST /api/geraete/einloesen` — Code + Pruefwort gegen den
 * Geraete-Schluessel (Welle O4, Schritt 2). Ohne Anmeldung erreichbar (die
 * App hat keine Sitzung an der Web-Instanz); geschuetzt durch den Einmal-Code
 * (256 Bit, fuenf Minuten, einmal einloesbar) UND das Pruefwort, das nur die
 * App kennt. Der Schluessel steht nur in dieser einen Antwort.
 */
import { NextResponse } from 'next/server'
import { codeEinloesen, GeraeteCodeAbgelehnt } from '@/lib/geraete/geraete-schluessel-service'

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => null)) as { code?: unknown; pruefwort?: unknown } | null
    const ergebnis = await codeEinloesen(body?.code, body?.pruefwort)
    return NextResponse.json(ergebnis, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof GeraeteCodeAbgelehnt) return NextResponse.json({ error: error.message }, { status: 401 })
    console.error('[Geraete] Einloesen gescheitert:', error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: 'Einlösen gescheitert' }, { status: 500 })
  }
}
