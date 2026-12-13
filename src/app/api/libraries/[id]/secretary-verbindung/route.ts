/**
 * POST /api/libraries/[id]/secretary-verbindung
 *
 * Prüft die GESPEICHERTE Secretary-Verbindung einer eigenen Library (Adresse
 * erreichbar, Schlüssel gültig, Dienste bereit) und meldet, was gespeichert
 * ist. Der Schlüssel verlässt den Server nie; die Antwort sagt nur, ob einer
 * vorliegt. Logik in `src/lib/secretary/verbindung-pruefen.ts`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { LibraryService } from '@/lib/services/library-service'
import { pruefeSecretaryVerbindung } from '@/lib/secretary/verbindung-pruefen'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: libraryId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const email = user?.emailAddresses?.[0]?.emailAddress
  if (!email) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })

  try {
    const library = await LibraryService.getInstance().getLibrary(email, libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    const bericht = await pruefeSecretaryVerbindung(library)
    return NextResponse.json(bericht)
  } catch (error) {
    console.error('[secretary-verbindung] Prüfung gescheitert:', error)
    const meldung = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ error: `Prüfung gescheitert: ${meldung}` }, { status: 500 })
  }
}
