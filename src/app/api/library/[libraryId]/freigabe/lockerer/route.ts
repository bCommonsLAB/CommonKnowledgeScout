/**
 * @fileoverview API: GET /api/library/[libraryId]/freigabe/lockerer
 *
 * E16, Welle F1: Dateien, deren Freigabe lockerer ist als die Mindest-Freigabe
 * der Library. Erhoeht jemand die Mindest-Freigabe, aendert KnowledgeScout keine
 * Datei still; die Einstellungen zeigen diese Liste, der Owner entscheidet.
 *
 * Query `mindest` (optional): gegen diesen Wert pruefen statt gegen den
 * gespeicherten (Vorschau vor dem Speichern). Nur lesen.
 *
 * Liest alle Twin-Dokumente der Library — eine ausdrueckliche Wartungs-Abfrage,
 * die die Oberflaeche nur auf Knopfdruck stellt.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { LibraryService } from '@/lib/services/library-service'
import { getAllShadowTwins } from '@/lib/repositories/shadow-twin-repo'
import { FreigabeFehler, leseFreigabe, mindestFreigabeDerLibrary } from '@/lib/freigabe/freigabe'
import { dateienLockererAls } from '@/lib/freigabe/freigabe-twin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse' }, { status: 401 })

  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })

  try {
    const angefragt = request.nextUrl.searchParams.get('mindest')
    const mindest = angefragt === null ? mindestFreigabeDerLibrary(library.config) : leseFreigabe(angefragt, 'Abfrage (mindest)')
    const { lockerer, unlesbar } = dateienLockererAls(await getAllShadowTwins(libraryId), mindest)
    return NextResponse.json({ mindest, lockerer, unlesbar })
  } catch (err) {
    if (err instanceof FreigabeFehler) return NextResponse.json({ error: err.message }, { status: 400 })
    console.error('[freigabe/lockerer] Abfrage fehlgeschlagen:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
