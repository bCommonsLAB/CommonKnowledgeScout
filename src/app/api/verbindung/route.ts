/**
 * @fileoverview `/api/verbindung` — Verbindung DIESER App mit einer Web-Instanz (Welle O4).
 *
 * - GET: Stand (verbunden mit welcher Adresse, als welches Geraet) — nie der Schluessel.
 * - POST `{ adresse }`: verbinden; die Antwort kommt, wenn das Anmelde-Fenster fertig ist.
 * - DELETE: trennen (am Server widerrufen, auf dem Geraet loeschen).
 *
 * Nur in einer Instanz mit der Faehigkeit `webInstanzVerbinden` (Desktop-App,
 * Modus `lokal`). Eine Web-Instanz verbindet sich nicht selbst: 404.
 */
import { NextResponse } from 'next/server'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import { AdressFehler } from '@/lib/verbindung/adresse'
import { trennen, verbinden, VerbindenFehler, verbindungsStand } from '@/lib/verbindung/verbinden'

function nurMitVerbinden(): NextResponse | null {
  if (getAuthCapabilities().webInstanzVerbinden) return null
  return NextResponse.json({ error: 'Nur die Desktop-App verbindet sich mit einer Web-Instanz.' }, { status: 404 })
}

function fehler(error: unknown): NextResponse {
  if (error instanceof VerbindenFehler || error instanceof AdressFehler) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
  const meldung = error instanceof Error ? error.message : String(error)
  console.error('[Verbindung] Fehler:', meldung)
  return NextResponse.json({ error: meldung }, { status: 500 })
}

export async function GET(): Promise<NextResponse> {
  const gesperrt = nurMitVerbinden()
  if (gesperrt) return gesperrt
  try {
    return NextResponse.json(await verbindungsStand(), { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return fehler(error)
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gesperrt = nurMitVerbinden()
  if (gesperrt) return gesperrt
  try {
    const body = (await request.json().catch(() => null)) as { adresse?: unknown } | null
    return NextResponse.json(await verbinden(body?.adresse))
  } catch (error) {
    return fehler(error)
  }
}

export async function DELETE(): Promise<NextResponse> {
  const gesperrt = nurMitVerbinden()
  if (gesperrt) return gesperrt
  try {
    return NextResponse.json(await trennen())
  } catch (error) {
    return fehler(error)
  }
}
