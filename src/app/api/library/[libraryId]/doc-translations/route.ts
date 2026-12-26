/**
 * @fileoverview GET/POST /api/library/[libraryId]/doc-translations
 *
 * @description
 * Reiter „Uebersetzungen" im Archiv (Datei-Vorschau → Transformation).
 *  - GET `?fileId=`: Zustand je Sprache — Original, wirksame Uebersetzung und
 *    Status je Feld, der Seitentext je Abschnitt.
 *  - POST: `save` (von Hand korrigieren), `discard` (Korrektur zuruecknehmen),
 *    `keep` (ueberholte Fassung behalten), `retranslate` (Sprache neu uebersetzen).
 *
 * Lesen darf, wer Lesezugang hat (`canReadLibrary`; die Antwort enthaelt den ganzen Text
 * samt geschuetzten Abschnitten — auch bei oeffentlicher Library nichts fuer Fremde); schreiben nur Owner und Moderation —
 * dieselbe Grenze wie beim Uebersetzen-Lassen (`docs/publish`).
 *
 * @module api/library/doc-translations
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { loadDocTranslations, mutateDocTranslation, retranslateDocLocale } from '@/lib/doc-translations/service'
import { TranslationInputError } from '@/lib/doc-translations/mutations'
import type { RowTarget } from '@/lib/doc-translations/types'

const SCOPE = 'api/library/doc-translations'

interface Access {
  userEmail: string
  library: NonNullable<Awaited<ReturnType<typeof loadLibraryChatContext>>>['library']
  canEdit: boolean
}

async function resolveAccess(libraryId: string): Promise<Access | NextResponse> {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
  if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })
  const ctx = await loadLibraryChatContext(userEmail, libraryId)
  if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
  if (!(await canReadLibrary(libraryId, userEmail))) return NextResponse.json({ error: 'Kein Lesezugang zu dieser Library' }, { status: 403 })
  return { userEmail, library: ctx.library, canEdit: await isCoCreatorOrOwner(libraryId, userEmail) }
}

function fail(error: unknown, what: string): NextResponse {
  const message = error instanceof Error ? error.message : String(error)
  if (error instanceof TranslationInputError) return NextResponse.json({ error: message }, { status: 400 })
  FileLogger.error(SCOPE, what, { error: message })
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> },
): Promise<NextResponse> {
  try {
    const { libraryId } = await params
    const access = await resolveAccess(libraryId)
    if (access instanceof NextResponse) return access
    const fileId = request.nextUrl.searchParams.get('fileId')
    if (!fileId) return NextResponse.json({ error: 'fileId ist erforderlich' }, { status: 400 })
    return NextResponse.json(await loadDocTranslations(access.library, fileId, access.canEdit))
  } catch (error) {
    return fail(error, 'Zustand der Uebersetzungen konnte nicht geladen werden')
  }
}

interface PostBody {
  fileId?: unknown
  locale?: unknown
  action?: unknown
  target?: unknown
  value?: unknown
}

/** Prueft das Ziel der Aktion; alles Unbekannte ist ein Eingabefehler. */
function parseTarget(raw: unknown): RowTarget {
  const t = (raw ?? {}) as { kind?: unknown; fieldKey?: unknown; index?: unknown }
  if (t.kind === 'field' && typeof t.fieldKey === 'string' && t.fieldKey !== '') return { kind: 'field', fieldKey: t.fieldKey }
  if ((t.kind === 'section' || t.kind === 'orphan') && typeof t.index === 'number' && Number.isInteger(t.index) && t.index >= 0) {
    return { kind: t.kind, index: t.index }
  }
  throw new TranslationInputError('target ist ungültig: erwartet field+fieldKey oder section/orphan+index')
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> },
): Promise<NextResponse> {
  try {
    const { libraryId } = await params
    const access = await resolveAccess(libraryId)
    if (access instanceof NextResponse) return access
    if (!access.canEdit) return NextResponse.json({ error: 'Nur Owner und Co-Creators dürfen Übersetzungen ändern' }, { status: 403 })

    const body = (await request.json()) as PostBody
    const fileId = typeof body.fileId === 'string' ? body.fileId : ''
    const locale = typeof body.locale === 'string' ? body.locale : ''
    if (!fileId || !locale) return NextResponse.json({ error: 'fileId und locale sind erforderlich' }, { status: 400 })
    const base = { library: access.library, fileId, locale, userEmail: access.userEmail }

    if (body.action === 'retranslate') {
      const jobId = await retranslateDocLocale(base)
      return NextResponse.json({ success: true, jobId })
    }
    if (body.action !== 'save' && body.action !== 'discard' && body.action !== 'keep') {
      return NextResponse.json({ error: 'action muss save, discard, keep oder retranslate sein' }, { status: 400 })
    }
    await mutateDocTranslation({
      ...base,
      action: body.action,
      target: parseTarget(body.target),
      value: typeof body.value === 'string' ? body.value : undefined,
    })
    return NextResponse.json(await loadDocTranslations(access.library, fileId, true))
  } catch (error) {
    return fail(error, 'Aktion an einer Uebersetzung gescheitert')
  }
}
