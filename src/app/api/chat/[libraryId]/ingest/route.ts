import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { IngestionService } from '@/lib/chat/ingestion-service'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { einrichtenRechtAntwort } from '@/lib/library-access/einrichten-recht'
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { deleteAllIndexDocsOfLibrary } from '@/lib/repositories/index-abschnitte-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress

    if (!userId || !userEmail) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Den Suchindex ändern')
    if (verweigert) return verweigert

    // Steuerung per Query-Flag: ?mode=test | ?mode=reset
    const mode = new URL(request.url).searchParams.get('mode')
    if (mode === 'test') {
      const res = await IngestionService.runMinimalTest(userEmail, libraryId)
      return NextResponse.json({ status: 'upserted', ...res })
    }
    if (mode === 'reset') {
      // Den ganzen Index leeren ist Begleiten, wie `chat/[libraryId]/index` DELETE und die Bruecke.
      const nichtEinrichten = await einrichtenRechtAntwort(userEmail, libraryId, 'Den Suchindex leeren')
      if (nichtEinrichten) return nichtEinrichten
      const ctx = await loadLibraryChatContext(userEmail, libraryId)
      if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
      const libraryKey = getCollectionNameForLibrary(ctx.library)
      const ort = indexOrtFuer(ctx.library)
      // Alle Vektoren der Library löschen
      await deleteAllIndexDocsOfLibrary(ort)
      return NextResponse.json({ status: 'cleared', collection: libraryKey })
    }

    const { jobId } = await IngestionService.enqueueLibraryIngestion(userEmail, libraryId)
    return NextResponse.json({ status: 'enqueued', jobId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Interner Fehler'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}


