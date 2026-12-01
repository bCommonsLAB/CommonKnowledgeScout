/**
 * GET /api/chat/[libraryId]/queries/[queryId]/prompt — Prompt-Info
 * (Owner 02.12.2026): wie die Anfrage an das Sprachmodell fuer diese Antwort
 * aufgebaut ist. Eine REKONSTRUKTION aus den Einstellungen der Antwort
 * (`prompt-rekonstruktion.ts`), kein Beleg des damals Gesendeten. Lesbar wie
 * das Fragen-Log selbst: fuer die Person, der die Frage gehoert (Anmeldung
 * oder Sitzungskennung `X-Session-ID`).
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { getLocale } from '@ks/i18n'
import { explorerGate } from '@ks/module-explorer'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { getQueryLogById } from '@/lib/db/queries-repo'
import { rekonstruierePrompt } from '@/lib/chat/prompt-rekonstruktion'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string; queryId: string }> },
) {
  const gated = explorerGate(request)
  if (gated) return gated

  const { libraryId, queryId } = await params
  try {
    const { userId } = await auth()
    const userEmail = (await currentUser())?.emailAddresses?.[0]?.emailAddress
    const sessionId = request.headers.get('x-session-id') || undefined

    const ctx = await loadLibraryChatContext(userEmail || '', libraryId)
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    if (!ctx.library.config?.publicPublishing?.isPublic && (!userId || !userEmail)) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }
    // Ohne Anmeldung und ohne Sitzungskennung gehoert der Person kein Log.
    if (!userEmail && !sessionId) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const log = await getQueryLogById({ libraryId, queryId, userEmail, sessionId })
    if (!log) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    // Die Einstellungen der Antwort stehen in `cacheParams`; ohne sie (sehr alte Eintraege,
    // Themenuebersicht) gibt es nichts nachzubauen — eine Auskunft, kein Fehler.
    const cp = log.cacheParams
    if (!cp || (cp.queryType ?? 'question') !== 'question') return NextResponse.json({ status: 'fehlt' })

    // Sprache der Oberflaeche wie beim Senden: sie loest die Antwortsprache `global` auf.
    const uiLocale = getLocale(undefined, request.cookies.get('locale')?.value, request.headers.get('accept-language') || undefined)
    const teile = rekonstruierePrompt(cp, parseFacetDefs(ctx.library), uiLocale)
    return NextResponse.json({ status: 'ok', teile, ...(cp.llmModel ? { model: cp.llmModel } : {}) })
  } catch (error) {
    console.error('[api/chat/queries/prompt] GET error', { error: error instanceof Error ? error.message : String(error), queryId, libraryId })
    return NextResponse.json({ error: 'Interner Fehler' }, { status: 500 })
  }
}
