/**
 * @fileoverview GET /api/library/[libraryId]/stueck-personen?sourceId=…&name=…
 * — wer eine Datei hochgeladen und aufbereitet hat (Welle Z1).
 *
 * Nur Besitzer und Co-Creators; die Antwort traegt Anzeigenamen, nie
 * E-Mail-Adressen. Bewusst NICHT Teil von `doc-meta`: Jene Route ist
 * oeffentlich.
 *
 * @module api/library
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerProvider } from '@/lib/storage/server-provider'
import { zugangPruefen } from '@/lib/website-seite/route-zugang'
import { personenAmStueck } from '@/lib/urheberschaft/personen'

export async function GET(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const zugang = await zugangPruefen(libraryId)
  if (!zugang.ok) return zugang.antwort
  if (!zugang.darf) return NextResponse.json({ error: 'Nur Besitzer und Co-Creators' }, { status: 403 })
  const sourceId = request.nextUrl.searchParams.get('sourceId')?.trim()
  if (!sourceId) return NextResponse.json({ error: 'sourceId ist erforderlich' }, { status: 400 })
  try {
    return NextResponse.json(await personenAmStueck({
      libraryId, sourceId, name: request.nextUrl.searchParams.get('name'),
      holeProvider: () => getServerProvider(zugang.userEmail, libraryId),
    }))
  } catch (error) {
    console.error('[stueck-personen] Fehler:', error)
    return NextResponse.json({ error: 'Personen konnten nicht geladen werden' }, { status: 500 })
  }
}
