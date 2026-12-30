/**
 * @fileoverview Darf ich an Einträgen dieser Library Felder pflegen?
 *
 * GET /api/libraries/[id]/me/feldpflege → { darf: boolean }
 *
 * Nur für die Anzeige des Knopfs „Angaben bearbeiten“; liest keine Dateien.
 * Geprüft wird beim Laden und Speichern der Felder noch einmal.
 */

import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { darfFelderPflegen } from '@/lib/repositories/library-feldpflege'
import { LibraryService } from '@/lib/services/library-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id: libraryId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })
  try {
    if (!(await darfFelderPflegen(libraryId, userEmail))) return NextResponse.json({ darf: false })
    const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
    const darf = library !== null && library !== undefined && parseFacetDefs(library).some((def) => def.pflege !== undefined)
    return NextResponse.json({ darf })
  } catch (error) {
    console.error('[me/feldpflege] Recht nicht prüfbar:', error)
    return NextResponse.json({ error: 'Das Recht ließ sich nicht prüfen.' }, { status: 500 })
  }
}
