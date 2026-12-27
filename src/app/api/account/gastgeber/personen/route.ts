/** POST /api/account/gastgeber/personen: Ordner einer Person im Gäste-Ordner festlegen (ADR 0017). */

import type { NextRequest, NextResponse } from 'next/server'
import { legeGastOrdnerFest } from '@/lib/gast-library/person-ordner'
import { leseBody, mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastgeberAnsicht } from '@/lib/gast-library/verwalten'

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await leseBody(request)
  return mitKonto('Speichern', async (email) => {
    await legeGastOrdnerFest(email, body)
    return ladeGastgeberAnsicht(email)
  })
}
