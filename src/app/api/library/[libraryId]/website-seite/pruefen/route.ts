/**
 * @fileoverview API: POST /api/library/[libraryId]/website-seite/pruefen
 *
 * Welle BR4, Knopf „Seite prüfen“. Body `{ sourceId }` (Storage-Id der
 * Markdown-Seite). Antwort: `SeitenPruefung` (Fehler, Warnungen, Bilder,
 * Bericht der publizierten Fassung). Liest nur, schreibt nichts, kein
 * Protokoll. Recht: mitgestalten. Kern: `src/lib/website-seite/seite-pruefen.ts`
 * (dieselben Funktionen wie `seite_pruefen` der Bruecke).
 */

import { NextRequest, NextResponse } from 'next/server'
import { FileLogger } from '@/lib/debug/logger'
import { getServerProvider } from '@/lib/storage/server-provider'
import { pruefeSeite } from '@/lib/website-seite/seite-pruefen'
import { mitgestaltenZugang, sourceIdAusBody } from '@/lib/website-seite/route-zugang'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  try {
    const zugang = await mitgestaltenZugang(libraryId)
    if (!zugang.ok) return zugang.antwort
    const eingabe = await sourceIdAusBody(request)
    if (!eingabe) return NextResponse.json({ error: 'sourceId ist Pflicht.' }, { status: 400 })
    const provider = await getServerProvider(zugang.userEmail, libraryId)
    const pruefung = await pruefeSeite({ library: zugang.library, provider, sourceId: eingabe.sourceId })
    return NextResponse.json(pruefung)
  } catch (err) {
    FileLogger.error('website-seite', 'Prüfen gescheitert', { libraryId, error: err instanceof Error ? err.message : String(err) })
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
