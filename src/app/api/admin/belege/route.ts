/**
 * @fileoverview Kostenbelege der Plattform (Welle K6, Figma E).
 *
 * @description
 * GET `?month=JJJJ-MM` (ohne Angabe: der laufende Monat) liefert alle Belege,
 * je Beleg seine Aufteilung auf Monate und den Anteil im gewaehlten Monat,
 * dazu die Summen des Monats — `null` heisst dort „kein Beleg", nie 0.
 * POST legt einen Beleg an. Monatskosten kommen NUR aus diesen Belegen.
 * Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route GET, POST /api/admin/belege
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort, leseJson } from '@/lib/admin/fehler-antwort'
import { monatAusAnfrage } from '@/lib/admin/monat-parameter'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { belegAusEingabe, BelegFehler } from '@/lib/belege/beleg-schema'
import { belegZeile, monatsSummen } from '@/lib/belege/beleg-summen'
import { erstelleBeleg, listeBelege } from '@/lib/repositories/kostenbelege-repo'
import type { BelegeAntwort } from '@/types/kostenbeleg'

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const angabe = monatAusAnfrage(request)
    if (!angabe.ok) return NextResponse.json({ error: angabe.error }, { status: 400 })
    const { belege, abgeschnitten } = await listeBelege()
    // Abgeschnitten gelesen waeren die Summen falsch — dann lieber ein Fehler als eine zu kleine Zahl.
    if (abgeschnitten) throw new Error('Mehr Belege als die Obergrenze der Liste — die Summen des Monats wären unvollständig')
    const antwort: BelegeAntwort = {
      monat: angabe.monat,
      belege: belege.map((b) => belegZeile(b, angabe.monat)),
      summen: monatsSummen(belege, angabe.monat),
    }
    return NextResponse.json(antwort)
  } catch (error) {
    return fehlerAntwort('admin-belege', 'Belege laden', error)
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const beleg = await erstelleBeleg(belegAusEingabe(await leseJson(request)))
    return NextResponse.json({ beleg }, { status: 201 })
  } catch (error) {
    if (error instanceof BelegFehler) return NextResponse.json({ error: error.message }, { status: 400 })
    return fehlerAntwort('admin-belege', 'Beleg anlegen', error)
  }
}
