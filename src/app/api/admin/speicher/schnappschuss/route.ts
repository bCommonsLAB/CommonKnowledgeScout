/**
 * @fileoverview „Schnappschuss jetzt nehmen" (Welle K6).
 *
 * @description
 * POST misst die Groessen aller Sammlungen der Datenbank (`$collStats`, keine
 * Dokumente), ordnet sie den Libraries zu und haelt das fuer den LAUFENDEN
 * Monat fest; ein vorhandener Schnappschuss des Monats wird ersetzt. Einen
 * vergangenen Monat kann man nicht nachmessen. Antwort: der Kopf des
 * Schnappschusses (Summen, nicht gelesene Sammlungen), ohne die Zeilen. Waren
 * Sammlungen nicht lesbar, ist er `unvollstaendig` und wird nicht zum
 * Verteilen benutzt.
 * Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route POST /api/admin/speicher/schnappschuss
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { nimmSchnappschuss } from '@/lib/speicher/schnappschuss-nehmen'

export async function POST(): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const { status, kopf } = await nimmSchnappschuss({ ausloeser: 'admin' })
    return NextResponse.json({
      // `vorhanden` = ein gleichzeitig gestarteter, juengerer Lauf gilt; dieser hat nichts hinterlassen.
      status,
      monat: kopf.monat, genommenAm: kopf.genommenAm, ausloeser: kopf.ausloeser, summe: kopf.summe,
      libraries: kopf.libraries, sammlungen: kopf.sammlungen, unvollstaendig: kopf.unvollstaendig, fehler: kopf.fehler, mehrfachBeansprucht: kopf.mehrfachBeansprucht,
    })
  } catch (error) {
    return fehlerAntwort('admin-speicher', 'Schnappschuss nehmen', error)
  }
}
