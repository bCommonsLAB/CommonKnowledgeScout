/**
 * @fileoverview `POST /api/geraete/anfrage` — Einmal-Code fuer ein Geraet
 * (Welle O4, Schritt 1). Nur mit Anmeldung an dieser Web-Instanz; die Seite
 * `/geraet-verbinden` ruft sie nach der Bestaetigung der Person auf.
 * Body: `{ geraetName, challenge }`. Antwort: `{ code }`.
 */
import { NextResponse } from 'next/server'
import { anfrageStellen, GeraeteEingabeFehler } from '@/lib/geraete/geraete-schluessel-service'
import { personDerSitzung } from '@/lib/geraete/person-der-sitzung'

export async function POST(request: Request): Promise<NextResponse> {
  const email = await personDerSitzung()
  if (email instanceof NextResponse) return email
  try {
    const body = (await request.json().catch(() => null)) as { geraetName?: unknown; challenge?: unknown } | null
    const code = await anfrageStellen(email, body?.geraetName, body?.challenge)
    return NextResponse.json({ code }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof GeraeteEingabeFehler) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[Geraete] Anfrage gescheitert:', error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: 'Anfrage gescheitert' }, { status: 500 })
  }
}
