/**
 * @fileoverview Admin-Sicht „Kosten aller Libraries" (Welle K7).
 *
 * @description
 * GET `?month=JJJJ-MM` (ohne Angabe: der laufende Monat). Je Library:
 * Erstellen (alles seit Beginn der Messung), Befragen (der Monat),
 * Datenhaltung (`null`, kommt mit Welle K6); dazu die Summe und
 * `kostenVerfuegbar` (Kurs gesetzt?). Scheitert eine Library, bleibt ihre
 * Zeile mit `fehler` stehen. Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route GET /api/admin/kosten
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { ladeKostenUebersicht } from '@/lib/admin/kosten-laden'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'

const MONAT = /^\d{4}-(0[1-9]|1[0-2])$/

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const angabe = new URL(request.url).searchParams.get('month')
    const monat = angabe === null || angabe === '' ? aktuellerMonat() : angabe
    if (!MONAT.test(monat)) {
      return NextResponse.json({ error: `month muss die Form JJJJ-MM haben (hier: "${monat}")` }, { status: 400 })
    }
    return NextResponse.json(await ladeKostenUebersicht(monat))
  } catch (error) {
    return fehlerAntwort('admin-kosten', 'Kosten laden', error)
  }
}
