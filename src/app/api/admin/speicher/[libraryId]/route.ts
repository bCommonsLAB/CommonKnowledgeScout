/**
 * GET /api/admin/speicher/[libraryId]
 *
 * Aufschluesselung einer Library — nur fuer den Admin der Plattform
 * (`KS_ADMIN_EMAIL`): Dokumente, Textbausteine und Embeddings in der
 * Vektor-Sammlung, erschlossene Quelldateien, Dateien im Blob-Speicher.
 * Liest die Dokumente der Library einmal durch; deshalb je Library auf Abruf.
 */

import { NextRequest, NextResponse } from 'next/server'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { LibraryService } from '@/lib/services/library-service'
import { libraryAufschluesseln } from '@/lib/speicher/library-aufschluesseln'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const admin = await pruefeKsAdmin()
  if (!admin.ok) return admin.antwort
  try {
    const library = await LibraryService.getInstance().getLibraryById(libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    return NextResponse.json(await libraryAufschluesseln(library))
  } catch (error) {
    console.error('[api/admin/speicher/library]', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}
