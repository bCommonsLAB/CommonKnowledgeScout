/**
 * @fileoverview Nextcloud Storage API Route - Server-seitige WebDAV-Operationen
 *
 * @description
 * API-Route fuer Nextcloud/WebDAV-Storage-Operationen. Delegiert alle Datei- und
 * Ordner-Operationen an den NextcloudProvider. Authentifizierung ueber Clerk,
 * WebDAV-Credentials werden aus der Library-Konfiguration geladen.
 *
 * @module storage
 *
 * @exports
 * - GET:    list, get, binary, path, download
 * - POST:   createFolder, upload
 * - DELETE: Item loeschen
 * - PATCH:  move, rename
 *
 * @usedIn
 * - Next.js Route-Handler unter /api/storage/nextcloud
 * - StorageFactory (client-seitiger Proxy-Provider)
 *
 * @dependencies
 * - @/lib/auth/server: Authentifizierung
 * - @/lib/services/library-service: Library-Lookup
 * - @/lib/storage/nextcloud-provider: WebDAV-Provider
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { archivSperreAntwort } from '@/lib/library-access/archiv-recht'
import { LibraryService } from '@/lib/services/library-service'
import { NextcloudProvider } from '@/lib/storage/nextcloud-provider'
import { loadLibraryConnection } from '@/lib/storage-connections/library-storage'
import { kennungImOrdner, meldeAusDerApp, schreibeMitUrheber } from '@/lib/urheberschaft/dateien'
import { relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht'
import type { Library as LibraryType } from '@/types/library'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

/** Normalisiert Query-Parameter ("undefined"/"null" → 'root'). */
function norm(value: string | null | undefined): string {
  const v = (value ?? '').trim()
  if (!v || v === 'undefined' || v === 'null') return 'root'
  return v
}

/**
 * Erstellt eine passende Fehler-Response.
 * Erkennt Rate-Limiting (429) und gibt den korrekten Status weiter,
 * statt pauschal 500 zu antworten.
 */
function errorResponse(method: string, error: unknown): NextResponse {
  const status = (error as { status?: number }).status
  const message = error instanceof Error ? error.message : 'Unbekannter Fehler'

  if (status === 429) {
    console.warn(`[nextcloud] ${method}: Rate-Limit erreicht (429)`)
    return NextResponse.json(
      { error: 'Nextcloud Rate-Limit erreicht. Bitte kurz warten und erneut versuchen.', retryable: true },
      { status: 429 },
    )
  }

  console.error(`[nextcloud] ${method} Fehler:`, error)
  return NextResponse.json({ error: message }, { status: status || 500 })
}

/** Ermittelt die E-Mail des authentifizierten Benutzers. */
async function getUserEmail(): Promise<string | undefined> {
  try {
    const { userId } = await auth()
    if (!userId) return undefined
    const user = await currentUser()
    return user?.emailAddresses?.[0]?.emailAddress
  } catch {
    return undefined
  }
}

/** Laedt eine aktivierte Library und prueft den Typ. */
async function getNextcloudLibrary(
  libraryId: string,
  email: string,
): Promise<LibraryType | undefined> {
  // Zentrale Berechtigungsprüfung über LibraryService.getLibrary():
  // Prüft eigene Libraries UND Co-Creator-/Reader-Zugriff automatisch.
  const svc = LibraryService.getInstance()
  const lib = await svc.getLibrary(email, libraryId)
  if (!lib || lib.type !== 'nextcloud') return undefined
  return lib
}

/**
 * Erstellt einen NextcloudProvider aus der Speicher-Verbindung der Library
 * (Plan Teil A: Zugangsdaten liegen an der Verbindung des Besitzers, nicht
 * mehr in `config.nextcloud`). Klarer 400-Fehler, wenn die Bindung fehlt.
 */
async function tryCreateProvider(library: LibraryType): Promise<NextcloudProvider | NextResponse> {
  try {
    const conn = await loadLibraryConnection(library)
    const nc = conn.nextcloud
    if (!nc) throw new Error(`Speicher-Verbindung "${conn.label}" traegt keine Nextcloud-Zugangsdaten.`)
    // library.path als Basispfad uebergeben, damit nur der konfigurierte Unterpfad sichtbar ist
    return new NextcloudProvider(nc.webdavUrl, nc.username, nc.appPassword, library.id, library.path)
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : String(error),
        errorCode: 'NEXTCLOUD_CONNECTION_MISSING',
      },
      { status: 400 },
    )
  }
}

/** Typ-Guard: prueft ob das Ergebnis ein Fehler-Response ist */
function isErrorResponse(result: NextcloudProvider | NextResponse): result is NextResponse {
  return result instanceof NextResponse
}

/** 404 = es gibt sie nicht; jeder andere Fehler ist keiner, den wir deuten duerfen. */
async function dateiVorhanden(provider: NextcloudProvider, kennung: string | null): Promise<boolean> {
  if (kennung === null) throw new Error('Ordner-Kennung ist kein Pfad')
  try {
    await provider.getItemById(kennung)
    return true
  } catch (error) {
    if ((error as { status?: number }).status === 404) return false
    throw error
  }
}

// ---------------------------------------------------------------------------
// GET – list | get | binary | path | download
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const action = sp.get('action')
  const fileId = norm(sp.get('fileId'))
  const libraryId = sp.get('libraryId')

  if (!libraryId) {
    return NextResponse.json({ error: 'libraryId ist erforderlich' }, { status: 400 })
  }

  const email = await getUserEmail()
  if (!email) {
    return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  }

  const library = await getNextcloudLibrary(libraryId, email)
  if (!library) {
    return NextResponse.json({ error: 'Nextcloud-Library nicht gefunden' }, { status: 404 })
  }
  const gesperrt = await archivSperreAntwort(libraryId, email)
  if (gesperrt) return gesperrt

  const result = await tryCreateProvider(library)
  if (isErrorResponse(result)) return result
  const provider = result

  try {
    switch (action) {
      case 'list': {
        const items = await provider.listItemsById(fileId)
        return NextResponse.json(items)
      }

      case 'get': {
        const item = await provider.getItemById(fileId)
        return NextResponse.json(item)
      }

      case 'binary': {
        if (!fileId || fileId === 'root') {
          return NextResponse.json({ error: 'Ungueltige Datei-ID' }, { status: 400 })
        }
        // Range (z. B. Audio-Sprung im Reiter „Korrektur"): nur das Teilstueck von Nextcloud holen.
        const range = request.headers.get('range')
        if (range && /^bytes=\d*-\d*$/.test(range.trim())) {
          const teil = await provider.getBinaryRange(fileId, range.trim())
          if (teil.status === 206 && teil.contentRange) {
            return new NextResponse(new Uint8Array(teil.data), {
              status: 206,
              headers: {
                'Content-Type': teil.mimeType,
                'Content-Length': teil.data.length.toString(),
                'Content-Range': teil.contentRange,
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'no-store',
              },
            })
          }
          console.warn('[nextcloud] Range nicht bedient, liefere ganze Datei', { fileId, range, status: teil.status })
        }
        const { blob, mimeType } = await provider.getBinary(fileId)
        const buffer = Buffer.from(await blob.arrayBuffer())
        return new NextResponse(buffer, {
          headers: {
            'Content-Type': mimeType,
            'Content-Length': buffer.length.toString(),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
          },
        })
      }

      case 'path': {
        const p = await provider.getPathById(fileId)
        return new NextResponse(p, { headers: { 'Content-Type': 'text/plain' } })
      }

      case 'download': {
        const url = await provider.getDownloadUrl(fileId)
        return NextResponse.json({ url })
      }

      default:
        return NextResponse.json({ error: 'Ungueltige Aktion' }, { status: 400 })
    }
  } catch (error) {
    return errorResponse('GET', error)
  }
}

// ---------------------------------------------------------------------------
// POST – createFolder | upload
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const action = sp.get('action')
  const fileId = norm(sp.get('fileId'))
  const libraryId = sp.get('libraryId') || ''

  const email = await getUserEmail()
  if (!email) {
    return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  }

  const library = await getNextcloudLibrary(libraryId, email)
  if (!library) {
    return NextResponse.json({ error: 'Nextcloud-Library nicht gefunden' }, { status: 404 })
  }
  const gesperrt = await archivSperreAntwort(libraryId, email)
  if (gesperrt) return gesperrt
  const verweigert = await mitgestaltenRechtAntwort(email, libraryId, 'Dateien ändern')
  if (verweigert) return verweigert

  const result = await tryCreateProvider(library)
  if (isErrorResponse(result)) return result
  const provider = result

  try {
    switch (action) {
      case 'createFolder': {
        const { name } = await request.json()
        const item = await provider.createFolder(fileId, name)
        return NextResponse.json(item)
      }

      case 'upload': {
        const formData = await request.formData()
        const file = formData.get('file')
        if (!file || !(file instanceof File)) {
          return NextResponse.json({ error: 'Keine gueltige Datei' }, { status: 400 })
        }
        const item = await schreibeMitUrheber({
          library, userEmail: email, kanal: 'app', datei: file, ordnerId: fileId,
          ersetzt: () => dateiVorhanden(provider, kennungImOrdner(fileId, file.name)),
          schreibe: (datei) => provider.uploadFile(fileId, datei),
        })
        return NextResponse.json(item)
      }

      default:
        return NextResponse.json({ error: 'Ungueltige Aktion' }, { status: 400 })
    }
  } catch (error) {
    return errorResponse('POST', error)
  }
}

// ---------------------------------------------------------------------------
// DELETE
// ---------------------------------------------------------------------------

export async function DELETE(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const fileId = norm(sp.get('fileId'))
  const libraryId = sp.get('libraryId') || ''

  if (!fileId || fileId === 'root') {
    return NextResponse.json({ error: 'Ungueltige Datei-ID' }, { status: 400 })
  }

  const email = await getUserEmail()
  if (!email) {
    return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  }

  const library = await getNextcloudLibrary(libraryId, email)
  if (!library) {
    return NextResponse.json({ error: 'Nextcloud-Library nicht gefunden' }, { status: 404 })
  }
  const gesperrt = await archivSperreAntwort(libraryId, email)
  if (gesperrt) return gesperrt
  const verweigert = await mitgestaltenRechtAntwort(email, libraryId, 'Dateien ändern')
  if (verweigert) return verweigert

  const result = await tryCreateProvider(library)
  if (isErrorResponse(result)) return result
  const provider = result

  try {
    await provider.deleteItem(fileId)
    await meldeAusDerApp(libraryId, { aktion: 'geloescht', sourceId: fileId })
    return NextResponse.json({ success: true })
  } catch (error) {
    return errorResponse('DELETE', error)
  }
}

// ---------------------------------------------------------------------------
// PATCH – move | rename
// ---------------------------------------------------------------------------

export async function PATCH(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const action = sp.get('action')
  const fileId = norm(sp.get('fileId'))
  const libraryId = sp.get('libraryId') || ''

  if (!fileId || fileId === 'root') {
    return NextResponse.json({ error: 'Ungueltige Datei-ID' }, { status: 400 })
  }

  const email = await getUserEmail()
  if (!email) {
    return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  }

  const library = await getNextcloudLibrary(libraryId, email)
  if (!library) {
    return NextResponse.json({ error: 'Nextcloud-Library nicht gefunden' }, { status: 404 })
  }
  const gesperrt = await archivSperreAntwort(libraryId, email)
  if (gesperrt) return gesperrt
  const verweigert = await mitgestaltenRechtAntwort(email, libraryId, 'Dateien ändern')
  if (verweigert) return verweigert

  const result = await tryCreateProvider(library)
  if (isErrorResponse(result)) return result
  const provider = result

  try {
    if (action === 'rename') {
      const body = (await request.json().catch(() => ({}))) as { name?: string }
      if (!body.name) {
        return NextResponse.json({ error: 'Neuer Name fehlt' }, { status: 400 })
      }
      const item = await provider.renameItem(fileId, body.name)
      await meldeAusDerApp(libraryId, { aktion: 'verschoben', sourceId: item.id, vorherigeSourceId: fileId })
      return NextResponse.json(item)
    }

    // Default: move
    const newParentId = sp.get('newParentId')
    if (!newParentId) {
      return NextResponse.json({ error: 'newParentId fehlt' }, { status: 400 })
    }
    await provider.moveItem(fileId, newParentId)
    const name = relativerPfadAusKennung(fileId)?.split('/').pop()
    const neueKennung = name ? kennungImOrdner(newParentId, name) : null
    if (neueKennung) await meldeAusDerApp(libraryId, { aktion: 'verschoben', sourceId: neueKennung, vorherigeSourceId: fileId })
    return NextResponse.json({ success: true })
  } catch (error) {
    return errorResponse('PATCH', error)
  }
}
