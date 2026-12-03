/**
 * @fileoverview Admin-API: welche Libraries welches Sprachmodell eingestellt haben.
 *
 * @description
 * GET liefert jede gesetzte Modell-Einstellung aller Libraries aller Personen
 * mit ihrem Stand zur Liste (`aktiv`, `abgeschaltet`, `fehlt`, `ungueltig`).
 * Die Seite „Sprachmodelle" zeigt daraus die Libraries mit unbekannten Modellen
 * und warnt vor dem Abschalten/Loeschen eines noch eingestellten Modells.
 * Enthaelt Owner-E-Mails — nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route /api/admin/llm-models/verwendung
 */

import { NextResponse } from 'next/server'
import { listeLibraryModellWerte } from '@/lib/admin/alle-libraries'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { listeAlleModelle } from '@/lib/db/llm-models-admin-repo'
import { ermittleModellVerwendung } from '@/lib/llm-models/modell-verwendung'
import type { ModellVerwendungAntwort } from '@/types/sprachmodell'

const SCOPE = 'admin-llm-models-verwendung'

export async function GET(): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const [libraries, modelle] = await Promise.all([listeLibraryModellWerte(), listeAlleModelle()])
    const antwort: ModellVerwendungAntwort = { verwendungen: ermittleModellVerwendung(libraries, modelle) }
    return NextResponse.json(antwort)
  } catch (error) {
    return fehlerAntwort(SCOPE, 'Verwendung pruefen', error)
  }
}
