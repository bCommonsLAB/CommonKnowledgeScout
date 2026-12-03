/**
 * @fileoverview Einen Kostenbeleg aendern oder loeschen (Welle K6).
 *
 * @description
 * PATCH ersetzt die fachlichen Felder des Belegs (dieselbe Pruefung wie beim
 * Anlegen, alle Felder mitschicken). DELETE entfernt ihn. Beides wirkt sofort
 * auf die Verteilung: Sie wird beim Lesen gerechnet, nicht gespeichert.
 * 404, wenn es den Beleg nicht gibt. Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route PATCH, DELETE /api/admin/belege/[belegId]
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort, leseJson } from '@/lib/admin/fehler-antwort'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { belegAusEingabe, BelegFehler } from '@/lib/belege/beleg-schema'
import { aendereBeleg, loescheBeleg } from '@/lib/repositories/kostenbelege-repo'

interface Kontext {
  params: Promise<{ belegId: string }>
}

const NICHT_GEFUNDEN = { error: 'Beleg nicht gefunden' }

export async function PATCH(request: Request, { params }: Kontext): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const { belegId } = await params
    const beleg = await aendereBeleg(belegId, belegAusEingabe(await leseJson(request)))
    if (!beleg) return NextResponse.json(NICHT_GEFUNDEN, { status: 404 })
    return NextResponse.json({ beleg })
  } catch (error) {
    if (error instanceof BelegFehler) return NextResponse.json({ error: error.message }, { status: 400 })
    return fehlerAntwort('admin-belege', 'Beleg ändern', error)
  }
}

export async function DELETE(_request: Request, { params }: Kontext): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const { belegId } = await params
    if (!(await loescheBeleg(belegId))) return NextResponse.json(NICHT_GEFUNDEN, { status: 404 })
    return NextResponse.json({ geloescht: true })
  } catch (error) {
    return fehlerAntwort('admin-belege', 'Beleg löschen', error)
  }
}
