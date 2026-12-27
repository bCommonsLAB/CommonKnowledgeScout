/** POST /api/account/gastgeber/plaetze: Gast hinzufügen oder seinen Ordner ändern (ADR 0017). */

import type { NextRequest, NextResponse } from 'next/server'
import { setzePlatz } from '@/lib/gast-library/plaetze'
import { leseBody, mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastgeberAnsicht } from '@/lib/gast-library/verwalten'

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await leseBody(request)
  return mitKonto('Speichern', async (email) => {
    await setzePlatz(email, body)
    return ladeGastgeberAnsicht(email)
  })
}
