/**
 * @fileoverview `DELETE /api/geraete/[kennung]` — ein verbundenes Geraet
 * widerrufen (Welle O4). Ab sofort lehnt die Fern-Route jeden Aufruf mit
 * seinem Schluessel ab. Nur eigene Geraete.
 */
import { NextResponse } from 'next/server'
import { geraetWiderrufen, GeraeteEingabeFehler } from '@/lib/geraete/geraete-schluessel-service'
import { personDerSitzung } from '@/lib/geraete/person-der-sitzung'

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ kennung: string }> },
): Promise<NextResponse> {
  const { kennung } = await params
  const email = await personDerSitzung()
  if (email instanceof NextResponse) return email
  try {
    const widerrufen = await geraetWiderrufen(email, kennung)
    if (!widerrufen) return NextResponse.json({ error: 'Gerät nicht gefunden' }, { status: 404 })
    return NextResponse.json({ widerrufen: true })
  } catch (error) {
    if (error instanceof GeraeteEingabeFehler) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[Geraete] Widerruf gescheitert:', error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: 'Widerruf gescheitert' }, { status: 500 })
  }
}
