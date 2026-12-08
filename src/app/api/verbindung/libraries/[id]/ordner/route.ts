/**
 * @fileoverview `POST /api/verbindung/libraries/[id]/ordner` — Ordner dieses
 * Rechners fuer eine Library „Dateien bei den Helfern“ waehlen (Welle H3b).
 *
 * Oeffnet den Ordner-Dialog der Desktop-App, merkt den Pfad in der
 * verschluesselten Verbindungsdatei (nie an der Web-Instanz) und oeffnet die
 * Library danach neu; dabei laeuft die Kennungspruefung. Antwort wie beim
 * Oeffnen, oder `{ status: 'abgebrochen' }`, wenn die Person den Dialog schliesst.
 */
import { NextResponse } from 'next/server'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import { waehleHelferOrdner } from '@/lib/verbindung/helfer-ordner'
import { verbundeneLibraryOeffnen } from '@/lib/verbindung/verbundene-library-oeffnen'

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!getAuthCapabilities().webInstanzVerbinden) {
    return NextResponse.json({ error: 'Nur die Desktop-App wählt einen Ordner für eine verbundene Library.' }, { status: 404 })
  }
  const { id } = await params
  try {
    const pfad = await waehleHelferOrdner(id)
    if (pfad === null) return NextResponse.json({ status: 'abgebrochen', meldung: 'Kein Ordner gewählt.' }, { headers: { 'Cache-Control': 'no-store' } })
    const antwort = await verbundeneLibraryOeffnen(id)
    return NextResponse.json(antwort, { status: antwort.status === 'ok' ? 200 : 409, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    console.error('[Verbindung] Ordner wählen gescheitert:', meldung)
    return NextResponse.json({ status: 'fehler', meldung }, { status: 500 })
  }
}
