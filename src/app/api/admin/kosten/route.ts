/**
 * @fileoverview Admin-Sicht „Kosten aller Libraries" (Welle K7).
 *
 * @description
 * GET `?month=JJJJ-MM` (ohne Angabe: der laufende Monat). Je Library:
 * Erstellen (alles seit Beginn der Messung), Befragen (der Monat) und
 * Datenhaltung (Welle K6: Anteil an den Belegen des Monats nach belegtem Platz
 * — oder der Zustand „kein Beleg" / „kein Schnappschuss", nie 0); dazu die
 * Summe, der Monat als Ganzes (`datenhaltung`), „gemeinsam und verwaist", die
 * Gegenprobe fuer Sprachmodelle und `kostenVerfuegbar` (Kurs gesetzt?). Scheitert eine Library, bleibt ihre
 * Zeile mit `fehler` stehen. Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route GET /api/admin/kosten
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { ladeKostenUebersicht } from '@/lib/admin/kosten-laden'
import { monatAusAnfrage } from '@/lib/admin/monat-parameter'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const angabe = monatAusAnfrage(request)
    if (!angabe.ok) return NextResponse.json({ error: angabe.error }, { status: 400 })
    return NextResponse.json(await ladeKostenUebersicht(angabe.monat))
  } catch (error) {
    return fehlerAntwort('admin-kosten', 'Kosten laden', error)
  }
}
