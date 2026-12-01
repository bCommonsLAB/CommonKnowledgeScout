/**
 * @fileoverview Abgleich der Modell-Liste mit dem OpenRouter-Katalog.
 *
 * @description
 * POST ohne Inhalt — die Verwaltungsseite ruft das beim Oeffnen. Aktive
 * Modelle, die der Katalog nicht mehr fuehrt, werden abgeschaltet; die Antwort
 * ist die Liste, mit `abgeschaltet`, wenn etwas geschah. Ist der Katalog nicht
 * erreichbar oder unvollstaendig, bleibt alles, wie es ist (`katalogFehler`).
 * POST statt GET, weil der Aufruf schreibt.
 *
 * @route POST /api/admin/llm-models/abgleich
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { gleicheMitKatalogAb } from '@/lib/llm-models/verwaltung'

export async function POST(): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    return NextResponse.json(await gleicheMitKatalogAb())
  } catch (error) {
    return fehlerAntwort('admin-llm-models-abgleich', 'Abgleich', error)
  }
}
