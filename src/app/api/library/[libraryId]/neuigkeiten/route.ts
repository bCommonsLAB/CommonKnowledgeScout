/**
 * @fileoverview GET /api/library/[libraryId]/neuigkeiten?vor=<Zeitpunkt> —
 * „Was ist neu?“: wer hat wann was hochgeladen, aufbereitet, veroeffentlicht
 * oder geloescht (Welle Z1, Teil C). Nur Besitzer und Co-Creators; Namen,
 * nie E-Mail-Adressen.
 *
 * @module api/library
 */

import { NextRequest, NextResponse } from 'next/server'
import { zugangPruefen } from '@/lib/website-seite/route-zugang'
import { neuigkeitenDerLibrary } from '@/lib/urheberschaft/neuigkeiten'

export async function GET(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const zugang = await zugangPruefen(libraryId)
  if (!zugang.ok) return zugang.antwort
  if (!zugang.darf) return NextResponse.json({ error: 'Nur Besitzer und Co-Creators' }, { status: 403 })
  const vor = request.nextUrl.searchParams.get('vor') ?? undefined
  if (vor !== undefined && Number.isNaN(Date.parse(vor))) return NextResponse.json({ error: 'vor ist kein Zeitpunkt' }, { status: 400 })
  try {
    return NextResponse.json(await neuigkeitenDerLibrary(libraryId, vor))
  } catch (error) {
    console.error('[neuigkeiten] Fehler:', error)
    return NextResponse.json({ error: 'Neuigkeiten konnten nicht geladen werden' }, { status: 500 })
  }
}
