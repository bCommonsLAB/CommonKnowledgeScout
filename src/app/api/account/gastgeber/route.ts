/** GET/POST /api/account/gastgeber: „Gäste in meinem Speicher“, Einstellung und Liste (ADR 0017). */

import type { NextRequest, NextResponse } from 'next/server'
import { speichereEinstellung } from '@/lib/gast-library/gastgeber'
import { leseBody, mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastgeberAnsicht } from '@/lib/gast-library/verwalten'

export async function GET(): Promise<NextResponse> {
  return mitKonto('Laden', ladeGastgeberAnsicht)
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await leseBody(request)
  return mitKonto('Speichern', async (email) => {
    await speichereEinstellung(email, body)
    return ladeGastgeberAnsicht(email)
  })
}
