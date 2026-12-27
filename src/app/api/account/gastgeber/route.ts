/** GET /api/account/gastgeber: „Gäste in meinem Speicher“, Gäste mit Ordner und ihre Libraries (ADR 0017). */

import type { NextResponse } from 'next/server'
import { mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastgeberAnsicht } from '@/lib/gast-library/verwalten'

export async function GET(): Promise<NextResponse> {
  return mitKonto('Laden', ladeGastgeberAnsicht)
}
