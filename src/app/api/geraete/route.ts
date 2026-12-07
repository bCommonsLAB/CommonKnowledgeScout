/**
 * @fileoverview `GET /api/geraete` — verbundene Geraete der angemeldeten
 * Person (Welle O4, Geraete-Seite). Nur Kennung, Name und Zeitpunkte, nie
 * Pruefwerte oder Schluessel. Widerruf: `./[kennung]`.
 */
import { NextResponse } from 'next/server'
import { geraeteListen } from '@/lib/geraete/geraete-schluessel-service'
import { personDerSitzung } from '@/lib/geraete/person-der-sitzung'

export async function GET(): Promise<NextResponse> {
  const email = await personDerSitzung()
  if (email instanceof NextResponse) return email
  try {
    return NextResponse.json({ geraete: await geraeteListen(email) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[Geraete] Liste gescheitert:', error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: 'Liste gescheitert' }, { status: 500 })
  }
}
