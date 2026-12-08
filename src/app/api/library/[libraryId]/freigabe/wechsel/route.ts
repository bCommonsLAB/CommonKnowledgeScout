/**
 * @fileoverview API: POST /api/library/[libraryId]/freigabe/wechsel
 *
 * E16, Welle F4: Freigabe einer Datei wechseln. Body:
 * `{ sourceId: string, freigabe: 'intern' | 'oeffentlich', bestaetigt?: boolean }`.
 *
 * Recht: Mitgestalten (Besitzerin, Co-Creators; `isCoCreatorOrOwner`).
 * Wechsel nach „intern" loescht in der Medienablage; ohne `bestaetigt: true`
 * antwortet die Route mit 409 und dem Text der Rueckfrage und aendert nichts.
 * Regeln und Reihenfolge: `src/lib/freigabe/freigabe-wechsel*.ts`.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { wechsleFreigabe } from '@/lib/freigabe/freigabe-wechsel-ablauf'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import { MirrorDriftError } from '@/lib/shadow-twin/curation-plan'
import { getServerProvider } from '@/lib/storage/server-provider'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface WechselBody {
  sourceId?: unknown
  freigabe?: unknown
  bestaetigt?: unknown
}

export async function POST(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as WechselBody | null
  const sourceId = typeof body?.sourceId === 'string' ? body.sourceId.trim() : ''
  if (!sourceId || body?.freigabe === undefined) {
    return NextResponse.json({ error: 'sourceId und freigabe sind Pflicht.' }, { status: 400 })
  }
  if (body.bestaetigt !== undefined && typeof body.bestaetigt !== 'boolean') {
    return NextResponse.json({ error: 'bestaetigt muss true oder false sein.' }, { status: 400 })
  }

  try {
    if (!(await isCoCreatorOrOwner(libraryId, userEmail))) {
      return NextResponse.json({ error: 'Die Freigabe wechseln dürfen Besitzerin und Co-Creators.' }, { status: 403 })
    }
    const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
    if (!library) return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    const provider = await getServerProvider(userEmail, libraryId)
    const ergebnis = await wechsleFreigabe({
      library, userEmail, provider, sourceId, freigabe: body.freigabe, bestaetigt: body.bestaetigt === true,
    })
    if (ergebnis.ergebnis === 'rueckfrage') return NextResponse.json(ergebnis, { status: 409 })
    FileLogger.info('freigabe-wechsel', 'Freigabe gewechselt', {
      libraryId, sourceId, alt: ergebnis.alt, neu: ergebnis.neu, art: ergebnis.art,
      geloescht: ergebnis.medienablage?.geloescht, fehler: ergebnis.medienablage?.fehler.length,
      ingestJobId: ergebnis.lesersicht.stand === 'aktualisiert' ? ergebnis.lesersicht.ingestJobId : undefined,
    })
    return NextResponse.json(ergebnis)
  } catch (err) {
    if (err instanceof FreigabeFehler) return NextResponse.json({ error: err.message }, { status: 422 })
    if (err instanceof MirrorDriftError) return NextResponse.json({ error: err.message }, { status: 409 })
    FileLogger.error('freigabe-wechsel', 'Wechsel gescheitert', { libraryId, sourceId, error: err instanceof Error ? err.message : String(err) })
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
