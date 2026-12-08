/**
 * @fileoverview API: GET /api/library/[libraryId]/freigabe?sourceId=…
 *
 * E16, Welle F1: Was der Dialog „Aufbereiten & Publizieren" ueber die Freigabe
 * einer Datei wissen muss — die Mindest-Freigabe der Library und, falls die
 * Datei schon einen Twin hat, dessen Freigabe (`bestehend`, sonst `null`).
 * Fehlt das Feld im Twin, gilt die Bestandsregel (`ausBestandsregel: true`).
 * Nur lesen. Die Pruefung beim Start macht `/api/pipeline/process` selbst.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { LibraryService } from '@/lib/services/library-service'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { FreigabeFehler, mindestFreigabeDerLibrary } from '@/lib/freigabe/freigabe'
import { freigabeAusTwinDokument } from '@/lib/freigabe/freigabe-twin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse' }, { status: 401 })

  const sourceId = request.nextUrl.searchParams.get('sourceId')
  if (!sourceId) return NextResponse.json({ error: 'sourceId fehlt' }, { status: 400 })

  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })

  try {
    const mindest = mindestFreigabeDerLibrary(library.config)
    const twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds: [sourceId] })
    return NextResponse.json({ mindest, bestehend: freigabeAusTwinDokument(twins.get(sourceId)) })
  } catch (err) {
    if (err instanceof FreigabeFehler) return NextResponse.json({ error: err.message }, { status: 422 })
    console.error('[freigabe] Lesen fehlgeschlagen:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
