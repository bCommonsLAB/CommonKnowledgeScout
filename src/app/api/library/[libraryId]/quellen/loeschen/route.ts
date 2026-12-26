/**
 * @fileoverview POST: Datei oder Ordner aus dem Archiv loeschen, samt Twin,
 * Index-Eintrag und Medien (`src/lib/quelle-loeschen/`). Aufrufer: Dateiliste.
 *
 * Entfernen ist Mitgestalten: Owner und Co-Creators, wie `loeschen` der Bruecke
 * und `docs/delete`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { sitzungsPerson } from '@/lib/auth/sitzungs-email'
import { FileLogger } from '@/lib/debug/logger'
import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import { getServerProvider } from '@/lib/storage/server-provider'

export const maxDuration = 300

export async function POST(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await params
  try {
    const { email } = await sitzungsPerson()
    if (!email) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })

    const body = (await request.json().catch(() => null)) as { itemId?: unknown } | null
    const itemId = body?.itemId
    if (typeof itemId !== 'string' || itemId === '' || itemId === 'root') {
      return NextResponse.json({ error: 'itemId ist erforderlich' }, { status: 400 })
    }

    const library = await LibraryService.getInstance().getLibrary(email, libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    if (!(await isCoCreatorOrOwner(libraryId, email))) {
      return NextResponse.json({ error: 'Keine Berechtigung zum Löschen' }, { status: 403 })
    }

    const provider = await getServerProvider(email, libraryId)
    return NextResponse.json({ ok: true, ergebnis: await loescheQuelle({ library, userEmail: email, provider, itemId }) })
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    FileLogger.error('api/quellen/loeschen', 'Löschen fehlgeschlagen', { libraryId, error: meldung })
    return NextResponse.json({ error: meldung }, { status: 500 })
  }
}
