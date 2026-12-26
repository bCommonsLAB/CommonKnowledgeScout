/**
 * @fileoverview POST { itemIds }: Was gibt es zu diesen Dateien oder Ordnern?
 * Nur lesend, vor dem Loeschen. Zahlen, keine Inhalte und keine Personen.
 * POST wegen der Laenge der Liste. Owner und Co-Creators.
 */
import { NextRequest, NextResponse } from 'next/server'
import { istKennung, mitQuellenZugang } from '@/lib/quelle-loeschen/route-zugang'
import { ermittleVorschau } from '@/lib/quelle-loeschen/vorschau'

export const maxDuration = 300

export async function POST(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const body = (await request.json().catch(() => null)) as { itemIds?: unknown } | null
  return mitQuellenZugang(
    libraryId, 'Löschen',
    () => (Array.isArray(body?.itemIds) && body.itemIds.length > 0 && body.itemIds.every(istKennung) ? [...new Set(body.itemIds)] : null),
    async (zugang, itemIds) => ({ vorschau: await ermittleVorschau({ ...zugang, itemIds }) }),
  )
}
