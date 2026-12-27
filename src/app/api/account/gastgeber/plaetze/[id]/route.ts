/** DELETE /api/account/gastgeber/plaetze/[id]: Gast aus der Liste nehmen; seine Libraries bleiben. */

import type { NextRequest, NextResponse } from 'next/server'
import { entfernePlatz } from '@/lib/gast-library/plaetze'
import { mitKonto } from '@/lib/gast-library/route-hilfe'
import { ladeGastgeberAnsicht } from '@/lib/gast-library/verwalten'

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params
  return mitKonto('Entfernen', async (email) => {
    await entfernePlatz(email, id)
    return ladeGastgeberAnsicht(email)
  })
}
