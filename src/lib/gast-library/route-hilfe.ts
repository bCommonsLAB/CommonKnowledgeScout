/** Anmeldung und Fehler-Antworten der Gast-Routen, an einer Stelle. */

import 'server-only'
import { NextResponse } from 'next/server'
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler'
import { requireUserEmail } from '@/lib/storage-connections/route-helpers'
import { GastFehler } from './fehler'

/** Antworten nennen Personen und werden nie zwischengespeichert. */
export async function mitKonto(was: string, tun: (email: string) => Promise<unknown>): Promise<NextResponse> {
  try {
    const email = await requireUserEmail()
    if (email instanceof NextResponse) return email
    return NextResponse.json(await tun(email), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof GastFehler || error instanceof SpeicherortFehler) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error(`[gast-library] ${was} fehlgeschlagen:`, error)
    return NextResponse.json({ error: `${was} hat nicht geklappt. Bitte später noch einmal versuchen.` }, { status: 500 })
  }
}

export const leseBody = (request: Request): Promise<unknown> => request.json().catch(() => null)
