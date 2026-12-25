/**
 * @fileoverview POST /api/library/[libraryId]/stueck-ereignisse — der Browser
 * meldet, was er direkt im Speicher getan hat (OneDrive, Welle Z1).
 *
 * Die Person kommt aus der Sitzung, nie aus der Anfrage: Wer meldet, kann nur
 * fuer sich selbst sprechen. Nur Besitzer und Co-Creators.
 *
 * @module api/library
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { zugangPruefen } from '@/lib/website-seite/route-zugang'
import { meldeAusDerApp } from '@/lib/urheberschaft/dateien'

const MELDUNG = z.object({
  aktion: z.enum(['hochgeladen', 'ersetzt', 'geloescht']),
  sourceId: z.string().min(1).max(2000),
  name: z.string().min(1).max(500).optional(),
  ordnerId: z.string().min(1).max(2000).optional(),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const zugang = await zugangPruefen(libraryId)
  if (!zugang.ok) return zugang.antwort
  if (!zugang.darf) return NextResponse.json({ error: 'Nur Besitzer und Co-Creators' }, { status: 403 })
  const meldung = MELDUNG.safeParse(await request.json().catch(() => null))
  if (!meldung.success) return NextResponse.json({ error: 'Ungültige Meldung' }, { status: 400 })
  await meldeAusDerApp(libraryId, meldung.data)
  return NextResponse.json({ ok: true })
}
