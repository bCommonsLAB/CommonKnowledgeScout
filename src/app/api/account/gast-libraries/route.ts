/** /api/account/gast-libraries: GET bei wem ich Gast sein kann, POST Gast-Library anlegen (ADR 0017). */

import type { NextRequest, NextResponse } from 'next/server'
import { legeGastLibraryAn } from '@/lib/gast-library/anlegen'
import { ladeAngebote } from '@/lib/gast-library/gastgeber'
import { leseBody, mitKonto } from '@/lib/gast-library/route-hilfe'

export async function GET(): Promise<NextResponse> {
  return mitKonto('Laden', ladeAngebote)
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await leseBody(request)
  return mitKonto('Anlegen', (email) => legeGastLibraryAn(email, body))
}
