/**
 * @fileoverview `GET /api/verbindung/libraries` — Libraries der Person an der
 * verbundenen Web-Instanz (Welle O4), fuer die Liste „verbunden“.
 *
 * Antwort immer mit `status`: `ok` (Liste) oder der Grund, warum es keine
 * gibt (`nicht-verbunden`, `abgelehnt`, `nicht-erreichbar`, `fehler`) mit
 * Klartext. Kein Ausweichen auf lokale Daten.
 */
import { NextResponse } from 'next/server'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import { currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { LibraryService } from '@/lib/services/library-service'
import { verbundeneLibrariesAbrufen } from '@/lib/verbindung/verbundene-libraries'

const HTTP_STATUS = { ok: 200, 'nicht-verbunden': 409, abgelehnt: 403, 'kein-zugriff': 403, 'nicht-erreichbar': 502, fehler: 502 } as const

export async function GET(): Promise<NextResponse> {
  if (!getAuthCapabilities().webInstanzVerbinden) {
    return NextResponse.json({ error: 'Nur die Desktop-App verbindet sich mit einer Web-Instanz.' }, { status: 404 })
  }
  try {
    const user = await currentUser()
    const email = user ? getPreferredUserEmail(user) : ''
    if (!email) return NextResponse.json({ error: 'Besitzerin dieser App unbekannt' }, { status: 500 })
    const eigene = await LibraryService.getInstance().getUserLibraries(email)
    const antwort = await verbundeneLibrariesAbrufen(eigene.map((l) => l.id))
    return NextResponse.json(antwort, { status: HTTP_STATUS[antwort.status], headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    console.error('[Verbindung] Liste gescheitert:', meldung)
    return NextResponse.json({ status: 'fehler', meldung }, { status: 500 })
  }
}
