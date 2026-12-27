/** POST /api/account/gastgeber/gaeste/[id]: Zugriff einer Gast-Library beenden oder wieder erlauben. */

import type { NextRequest, NextResponse } from 'next/server'
import { leseBody, mitKonto } from '@/lib/gast-library/route-hilfe'
import { aendereGast, leseAktion } from '@/lib/gast-library/verwalten'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params
  const body = await leseBody(request)
  return mitKonto('Ändern', (email) => aendereGast(email, id, leseAktion(body)))
}
