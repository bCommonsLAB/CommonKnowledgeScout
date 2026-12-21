/**
 * @fileoverview API: POST /api/library/[libraryId]/website-seite/veroeffentlichen
 *
 * Welle BR4, Knopf „Seite veröffentlichen“. Body
 * `{ sourceId, trotzWarnungen?: boolean }`. Prueft, zieht fehlende Bilder aus
 * `web/images/` nach und publiziert (dieselben Funktionen wie
 * `bild_veroeffentlichen` und `dokument_publizieren` der Bruecke). Antwort 200
 * mit `stand: 'veroeffentlicht'` und Adresse, oder 422 mit `stand: 'abgebrochen'`
 * und dem Grund (nichts geschrieben, ausser bereits nachgezogenen Bildern).
 * Recht: mitgestalten. Schreibt einen Protokoll-Eintrag mit `kanal: 'app'`.
 */

import { NextRequest, NextResponse } from 'next/server'
import { FileLogger } from '@/lib/debug/logger'
import { mitProtokoll } from '@/lib/mcp/protokoll'
import { getServerProvider } from '@/lib/storage/server-provider'
import { veroeffentlicheSeite } from '@/lib/website-seite/seite-veroeffentlichen'
import { mitgestaltenZugang, sourceIdAusBody } from '@/lib/website-seite/route-zugang'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const BEGRUENDUNG_APP = 'Knopf „Seite veröffentlichen“ in der Datei-Vorschau'

export async function POST(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  try {
    const zugang = await mitgestaltenZugang(libraryId)
    if (!zugang.ok) return zugang.antwort
    const eingabe = await sourceIdAusBody(request)
    if (!eingabe) return NextResponse.json({ error: 'sourceId ist Pflicht.' }, { status: 400 })
    const { trotzWarnungen } = eingabe.body
    if (trotzWarnungen !== undefined && typeof trotzWarnungen !== 'boolean') {
      return NextResponse.json({ error: 'trotzWarnungen muss true oder false sein.' }, { status: 400 })
    }
    const provider = await getServerProvider(zugang.userEmail, libraryId)
    const ergebnis = await mitProtokoll(
      {
        werkzeug: 'seite_veroeffentlichen', libraryId, akteur: zugang.userEmail, kanal: 'app',
        begruendung: BEGRUENDUNG_APP, sourceId: eingabe.sourceId,
      },
      () => veroeffentlicheSeite({
        library: zugang.library, userEmail: zugang.userEmail, provider, sourceId: eingabe.sourceId, trotzWarnungen: trotzWarnungen === true,
      }),
    )
    return NextResponse.json(ergebnis, { status: ergebnis.stand === 'veroeffentlicht' ? 200 : 422 })
  } catch (err) {
    FileLogger.error('website-seite', 'Veröffentlichen gescheitert', { libraryId, error: err instanceof Error ? err.message : String(err) })
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
