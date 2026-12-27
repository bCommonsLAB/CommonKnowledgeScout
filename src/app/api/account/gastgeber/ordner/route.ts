/** GET /api/account/gastgeber/ordner?verbindung=&pfad=: Unterordner auf der eigenen Speicher-Verbindung, zum Auswählen. */

import type { NextRequest, NextResponse } from 'next/server'
import { listeOrdner } from '@/lib/gast-library/plaetze'
import { mitKonto } from '@/lib/gast-library/route-hilfe'

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url)
  return mitKonto('Laden', (email) => listeOrdner(email, searchParams.get('verbindung'), searchParams.get('pfad')))
}
