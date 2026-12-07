/**
 * @fileoverview `POST /api/verbindung/libraries/[id]` — eine verbundene Library
 * oeffnen bzw. pruefen (Welle H2).
 *
 * Liest den Steckbrief an der Web-Instanz und merkt ihn; danach steht die
 * Library in `GET /api/libraries` dieser App. Antwort immer mit `status`:
 * `ok` mit der Library oder der Grund mit Klartext (`nicht-erreichbar`,
 * `abgelehnt` = Geraet nicht mehr zugelassen, `kein-zugriff`, …). Kein
 * Ausweichen auf lokale Daten.
 */
import { NextResponse } from 'next/server'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import { verbundeneLibraryOeffnen } from '@/lib/verbindung/verbundene-library-oeffnen'

const HTTP_STATUS = {
  ok: 200, 'nicht-verbunden': 409, unbekannt: 404, doppelt: 409, abgelehnt: 403, 'kein-zugriff': 403,
  'nicht-erreichbar': 502, fehler: 502,
} as const

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!getAuthCapabilities().webInstanzVerbinden) {
    return NextResponse.json({ error: 'Nur die Desktop-App verbindet sich mit einer Web-Instanz.' }, { status: 404 })
  }
  const { id } = await params
  try {
    const antwort = await verbundeneLibraryOeffnen(id)
    return NextResponse.json(antwort, { status: HTTP_STATUS[antwort.status], headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    console.error('[Verbindung] Öffnen gescheitert:', meldung)
    return NextResponse.json({ status: 'fehler', meldung }, { status: 500 })
  }
}
