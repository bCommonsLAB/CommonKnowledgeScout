import { fordereTeppichAuffrischungNachArbeit } from '@/lib/external-jobs/teppich-auffrischung'
import { meldeSichtbarkeit } from '@/lib/urheberschaft/ereignisse-schreiben'
import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { deleteVectorsByFileId, getMetaByFileId } from '@/lib/repositories/vector-repo'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { zieheVerzeichnisNach } from '@/lib/library/verzeichnis-nachziehen'
import { indexOrtFuer } from '@/lib/repositories/index-ort'

/**
 * DELETE /api/chat/[libraryId]/docs/delete
 * Löscht MongoDB-Dokumente (Vektoren) für eine oder mehrere fileIds
 * 
 * Unterstützt:
 * - Einzel-Löschung: fileId als Query-Parameter
 * - Bulk-Löschung: Array von fileIds im Request-Body
 * 
 * WICHTIG: Löscht NUR MongoDB-Dokumente, NICHT die Dateien im Storage
 * Löscht alle Dokumente mit der angegebenen fileId (kind: 'meta', 'chunk', 'chapterSummary')
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  try {
    const { libraryId } = await params

    // Authentifizierung prüfen
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const user = await currentUser()
    if (!user?.emailAddresses?.[0]?.emailAddress) {
      return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })
    }
    const userEmail = user.emailAddresses[0].emailAddress

    // Library-Kontext laden
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    }

    // Entfernen ist Mitgestalten: Owner und Co-Creators (Sicherheitswelle 20.12.2026)
    const hasPermission = await isCoCreatorOrOwner(libraryId, userEmail)
    if (!hasPermission) {
      return NextResponse.json({ error: 'Keine Berechtigung zum Löschen' }, { status: 403 })
    }

    // Ermittle fileIds: Entweder aus Query-Parameter oder Request-Body
    const searchParams = request.nextUrl.searchParams
    const fileIdParam = searchParams.get('fileId')

    let fileIds: string[] = []

    if (fileIdParam) {
      // Einzel-Löschung: fileId aus Query-Parameter
      fileIds = [fileIdParam]
    } else {
      // Bulk-Löschung: fileIds aus Request-Body
      try {
        const body = await request.json() as { fileIds?: unknown[]; fileId?: unknown }
        if (Array.isArray(body.fileIds)) {
          fileIds = body.fileIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        } else if (typeof body.fileId === 'string') {
          fileIds = [body.fileId]
        } else {
          return NextResponse.json({ error: 'fileId oder fileIds erforderlich' }, { status: 400 })
        }
      } catch {
        return NextResponse.json({ error: 'Ungültiger Request-Body' }, { status: 400 })
      }
    }

    if (fileIds.length === 0) {
      return NextResponse.json({ error: 'Keine gültigen fileIds angegeben' }, { status: 400 })
    }

    // Collection-Name ermitteln
    const ort = indexOrtFuer(ctx.library)

    // Lösche alle Vektoren für jede fileId
    let deletedCount = 0
    const errors: Array<{ fileId: string; error: string }> = []

    for (const fileId of fileIds) {
      try {
        const eintrag = await getMetaByFileId(ort, fileId)
        await deleteVectorsByFileId(ort, fileId)
        deletedCount++
        if (eintrag) await meldeSichtbarkeit({ libraryId, userEmail, kanal: 'app' }, 'zurueckgezogen', { id: fileId, name: eintrag.fileName })
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unbekannter Fehler'
        errors.push({ fileId, error: errorMessage })
        console.error(`[API] Fehler beim Löschen von fileId ${fileId}:`, errorMessage)
      }
    }

    // Wenn alle Löschungen fehlgeschlagen sind, Fehler zurückgeben
    if (deletedCount === 0 && errors.length > 0) {
      return NextResponse.json(
        { 
          error: 'Alle Löschungen fehlgeschlagen',
          errors 
        },
        { status: 500 }
      )
    }

    // Dokumente sind aus dem Index: Nachbarn und Teppich ziehen von selbst nach.
    if (deletedCount > 0) {
      await fordereTeppichAuffrischungNachArbeit({ library: ctx.library, libraryId, userEmail, anlass: 'loeschen' })
    }

    // ADR 0015: `indexed: false` ins Frontmatter der Twins (wirft nicht, Ergebnis in der Antwort).
    const verzeichnis = deletedCount > 0
      ? await zieheVerzeichnisNach({
        library: ctx.library, userEmail, anlass: 'index-entfernt',
        fileIds: fileIds.filter((id) => !errors.some((e) => e.fileId === id)),
      })
      : undefined

    // Erfolgreiche Antwort mit Anzahl gelöschter Dokumente
    return NextResponse.json({
      success: true,
      verzeichnis,
      deletedCount,
      totalRequested: fileIds.length,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error) {
    console.error('[API] Fehler beim Löschen der Dokumente:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unbekannter Fehler'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}

