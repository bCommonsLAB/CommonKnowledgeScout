/**
 * @fileoverview Aufschluesselung einer Library, JETZT gemessen (Welle K6, Figma B).
 *
 * @description
 * GET liefert, was in der Vektor-Sammlung auf Dokumente, Textbausteine und
 * Embeddings entfaellt, wie viele Quelldateien erschlossen sind und was im
 * Blob-Speicher liegt. Liest die Dokumente der Library einmal durch
 * (`$bsonSize`) — deshalb je Library auf Abruf, nie fuer alle, und nicht Teil
 * des monatlichen Schnappschusses. 404, wenn es die Library nicht gibt.
 * Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route GET /api/admin/speicher/[libraryId]
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { LibraryService } from '@/lib/services/library-service'
import { libraryAufschluesseln } from '@/lib/speicher/library-aufschluesseln'

export async function GET(_request: Request, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const { libraryId } = await params
    const library = await LibraryService.getInstance().getLibraryById(libraryId)
    if (!library) return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    return NextResponse.json(await libraryAufschluesseln(library))
  } catch (error) {
    return fehlerAntwort('admin-speicher', 'Library aufschlüsseln', error)
  }
}
