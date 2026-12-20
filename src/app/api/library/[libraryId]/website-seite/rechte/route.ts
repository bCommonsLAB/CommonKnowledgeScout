/**
 * @fileoverview API: GET /api/library/[libraryId]/website-seite/rechte
 *
 * Welle BR4: Darf die angemeldete Person Website-Seiten pruefen und
 * veroeffentlichen (Stufe mitgestalten)? Antwort `{ darf: boolean }` — nur
 * fuer die Anzeige der Knoepfe. Die Routen `pruefen` und `veroeffentlichen`
 * pruefen das Recht bei jedem Aufruf selbst.
 */

import { NextResponse } from 'next/server'
import { zugangPruefen } from '@/lib/website-seite/route-zugang'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(_request: Request, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  try {
    const zugang = await zugangPruefen(libraryId)
    if (!zugang.ok) return zugang.antwort
    return NextResponse.json({ darf: zugang.darf })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
