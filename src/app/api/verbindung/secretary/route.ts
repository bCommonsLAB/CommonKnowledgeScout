/**
 * @fileoverview `/api/verbindung/secretary` — eigener Secretary dieses Geraets (Welle T2, aus PR #598).
 *
 * - GET: ist einer eingetragen, mit welcher Adresse — nie der Schluessel.
 * - PUT `{ adresse, schluessel }`: eintragen; gilt dann statt der Tickets der Web-Instanz.
 * - DELETE: entfernen; danach holt das Geraet wieder je Auftrag ein Ticket.
 *
 * Nur mit der Faehigkeit `webInstanzVerbinden` (Desktop-App); sonst 404.
 * Kein Protokoll mit Inhalt der Anfrage: Der Koerper traegt den Schluessel.
 */
import { NextResponse } from 'next/server'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import {
  SecretaryHandFehler,
  secretaryHandEintragen,
  secretaryHandEntfernen,
  secretaryHandStand,
  type SecretaryHandStand,
} from '@/lib/verbindung/secretary-hand'

function nurMitVerbinden(): NextResponse | null {
  if (getAuthCapabilities().webInstanzVerbinden) return null
  return NextResponse.json({ error: 'Nur die Desktop-App verbindet sich mit einer Web-Instanz.' }, { status: 404 })
}

async function antworten(arbeit: () => Promise<SecretaryHandStand>): Promise<NextResponse> {
  const gesperrt = nurMitVerbinden()
  if (gesperrt) return gesperrt
  try {
    return NextResponse.json(await arbeit(), { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof SecretaryHandFehler) return NextResponse.json({ error: error.message }, { status: 400 })
    const meldung = error instanceof Error ? error.message : String(error)
    console.error('[Verbindung] Eigener Secretary:', meldung)
    return NextResponse.json({ error: meldung }, { status: 500 })
  }
}

export async function GET(): Promise<NextResponse> {
  return antworten(secretaryHandStand)
}

export async function PUT(request: Request): Promise<NextResponse> {
  return antworten(async () => {
    const body = (await request.json().catch(() => null)) as { adresse?: unknown; schluessel?: unknown } | null
    return secretaryHandEintragen(body?.adresse, body?.schluessel)
  })
}

export async function DELETE(): Promise<NextResponse> {
  return antworten(secretaryHandEntfernen)
}
