/**
 * GET /api/chat/[libraryId]/queries/[queryId]/prompt — Prompt-Einsicht
 * (Owner 02.12.2026): der Text, der fuer diese Antwort an das Sprachmodell
 * ging. Lesbar wie das Fragen-Log selbst: fuer die Person, der die Frage
 * gehoert (Anmeldung oder Sitzungskennung `X-Session-ID`). Was bei einer
 * Antwort aus dem Cache gezeigt wird, entscheidet `prompt-einsicht.ts`.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { explorerGate } from '@ks/module-explorer'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getQueryLogById, getQueriesCollection } from '@/lib/db/queries-repo'
import { lesePromptEinsicht } from '@/lib/chat/prompt-einsicht'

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

    const eigenes = await getQueryLogById({ libraryId, queryId, userEmail, sessionId })
    if (!eigenes) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const col = await getQueriesCollection()
    const einsicht = await lesePromptEinsicht(eigenes, { userEmail, sessionId }, (id) =>
      col.findOne({ queryId: id, libraryId }, { projection: { _id: 0, queryId: 1, prompt: 1, retrieval: 1, userEmail: 1, sessionId: 1 } }),
    )
    return NextResponse.json(einsicht)
  } catch (error) {
    console.error('[api/chat/queries/prompt] GET error', { error: error instanceof Error ? error.message : String(error), queryId, libraryId })
    return NextResponse.json({ error: 'Interner Fehler' }, { status: 500 })
  }
}
