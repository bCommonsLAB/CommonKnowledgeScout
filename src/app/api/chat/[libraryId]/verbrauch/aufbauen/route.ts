/**
 * GET /api/chat/[libraryId]/verbrauch/aufbauen
 *
 * Was das Aufbauen eines Archivs gekostet hat (Welle K7, oeffentliche Sicht):
 * Summe und eine Zeile je Schritt der Erschliessung, ueber alle gemessenen
 * Laeufe und die Hochrechnung des Altbestands. Anonym lesbar, sobald die Library oeffentlich ist — dieselbe Regel
 * wie `../route.ts`. Es kommen NUR Zahlen: kein Modell, keine Job- oder
 * Datei-Kennung, kein Titel, keine Person.
 *
 * Gemessen wird erst seit Welle K4; `von` nennt den Tag des aeltesten
 * Messwerts. Aelteres wird hier nicht geschaetzt: Hat ein Nachtrag-Lauf den
 * Altbestand hochgerechnet (Welle K5), kommt dessen Betrag getrennt mit
 * (`hochgerechnetEur`, `gemessenAnteil`, `hochrechnungVom`) — ohne Preis je
 * Einheit und ohne Stichprobe.
 */

import { auth, currentUser } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { explorerGate } from '@ks/module-explorer'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { FileLogger } from '@/lib/debug/logger'
import { leseErschliessungVerbrauchFuerAuswertung } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { erschliessungAuswerten } from '@/lib/verbrauch/erschliessung-auswerten'
import { aufbauenOeffentlich } from '@/lib/verbrauch/oeffentlich-aufbauen'
import { aufgeloesteKennung, OEFFENTLICHER_FEHLER } from '@/lib/verbrauch/oeffentlich-route'
import { usdEurKurs } from '@/lib/verbrauch/rechnen'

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

    // Fehlt der Kurs, zeigt die Seite keine Kosten — sichtbar im Protokoll, nicht still 0.
    const kurs = usdEurKurs()
    if (kurs === null) console.warn('[api/chat/verbrauch/aufbauen] VERBRAUCH_USD_EUR_KURS ist nicht gesetzt — Kosten werden nicht ausgewiesen')

    // Gelesen wird mit der aufgeloesten Kennung der Library — der Pfad kann auch ein Slug sein.
    const { eintraege, abgeschnitten } = await leseErschliessungVerbrauchFuerAuswertung(aufgeloesteKennung(ctx.library))
    return NextResponse.json(aufbauenOeffentlich(erschliessungAuswerten(eintraege), { kurs, abgeschnitten }))
  } catch (error) {
    FileLogger.error('api/chat/verbrauch/aufbauen', 'Aufbau-Verbrauch konnte nicht gelesen werden', { error: error instanceof Error ? error.message : String(error) })
    // Die Meldung des Fehlers steht im Protokoll; nach aussen geht bei dieser anonym lesbaren Route nur ein neutraler Satz.
    return NextResponse.json({ error: OEFFENTLICHER_FEHLER.aufbauen }, { status: 500 })
  }
}
