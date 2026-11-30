/**
 * GET /api/chat/[libraryId]/verbrauch/aufbewahren
 *
 * Was das Aufbewahren eines Archivs kostet (Welle K6, oeffentliche Sicht): der
 * Anteil DIESER Library an den Monatskosten der Plattform im laufenden Monat,
 * dazu fuer „Ein Jahr im Vergleich" die Summe der bekannten Monate und die
 * Kosten der Fragen in zwoelf Monaten. Anonym lesbar, sobald die Library
 * oeffentlich ist — dieselbe Regel wie `../route.ts`.
 *
 * Es kommen NUR Betraege dieser Library: kein Beleg und kein Belegname, keine
 * Arbeit, kein Monatsbetrag der Plattform, kein Anteil, keine Groesse, nichts
 * von anderen Libraries. Fehlt Beleg oder Messung, steht der Zustand da
 * (`kein_beleg`, `kein_schnappschuss` …), nie 0.
 */

import { auth, currentUser } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { explorerGate } from '@ks/module-explorer'
import { monateBis } from '@/lib/belege/beleg-monate'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { listVerbrauchZeilen } from '@/lib/db/queries-verbrauch'
import { FileLogger } from '@/lib/debug/logger'
import { ladeAufbewahrenJahr } from '@/lib/verbrauch/aufbewahren-laden'
import { aufbewahrenOeffentlich, JAHR_MONATE } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import { fragenKostenStatus } from '@/lib/verbrauch/oeffentlich-format'
import { aufgeloesteKennung, OEFFENTLICHER_FEHLER } from '@/lib/verbrauch/oeffentlich-route'
import { aktuellerMonat, monatsGrenzen, usdEurKurs, verbrauchAuswerten } from '@/lib/verbrauch/rechnen'

export async function GET(req: NextRequest, { params }: { params: Promise<{ libraryId: string }> }) {
  const gated = explorerGate(req)
  if (gated) return gated
  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    // Gelesen wird mit der aufgeloesten Kennung der Library — der Pfad kann auch ein Slug sein.
    const kennung = aufgeloesteKennung(ctx.library)
    const monat = aktuellerMonat()
    const monate = monateBis(monat, JAHR_MONATE)
    const kurs = usdEurKurs()
    const [anteile, fragen] = await Promise.all([
      ladeAufbewahrenJahr(kennung, monat),
      listVerbrauchZeilen({ libraryId: kennung, von: monatsGrenzen(monate[0]).von, bis: monatsGrenzen(monat).bis }),
    ])
    const summen = verbrauchAuswerten(fragen.zeilen, { kurs, betrachter: {}, nurEigen: false, limit: 0 }).summen
    return NextResponse.json(aufbewahrenOeffentlich({
      monate: anteile,
      fragen: { kostenEur: summen.kostenEur, kostenStatus: fragenKostenStatus(summen), abgeschnitten: fragen.abgeschnitten },
    }))
  } catch (error) {
    FileLogger.error('api/chat/verbrauch/aufbewahren', 'Kosten des Aufbewahrens konnten nicht gelesen werden', { error: error instanceof Error ? error.message : String(error) })
    // Die Meldung des Fehlers steht im Protokoll; nach aussen geht bei dieser anonym lesbaren Route nur ein neutraler Satz.
    return NextResponse.json({ error: OEFFENTLICHER_FEHLER.aufbewahren }, { status: 500 })
  }
}
