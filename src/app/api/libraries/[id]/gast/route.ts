/** GET /api/libraries/[id]/gast: Liegt meine Library im Speicher einer anderen Person? */

import type { NextRequest, NextResponse } from 'next/server'
import { mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastHinweis } from '@/lib/gast-library/verwalten'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params
  return mitKonto('Laden', async (email) => ({ hinweis: await ladeGastHinweis(email, id) }))
}
