/**
 * POST /api/chat/[libraryId]/prompt-vorschau — Prompt-Info VOR der Frage (Owner 25.12.2026): wie
 * die Frage an das Sprachmodell formuliert waere, wenn der Besucher diese Art der Antwort waehlt.
 *
 * Adresse (Sprache, Perspektive, `rules`, Filter) und Koerper (`message`, `answerLength`) sind die
 * des Antwort-Streams. Ruft kein Sprachmodell, sucht nichts und speichert nichts; POST nur, damit
 * der Fragetext nicht in der Adresse steht. Zugriff wie beim Stream: oeffentliche Library oder
 * angemeldet; das Besucher-Passwort prueft der Loader.
 */

import { NextRequest, NextResponse } from 'next/server'
import * as z from 'zod'
import { auth, currentUser } from '@/lib/auth/server'
import { getLocale } from '@ks/i18n'
import { explorerGate } from '@ks/module-explorer'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { facettenAusAdresse } from '@/lib/chat/facetten-aus-adresse'
import { loeseAntwortregelnAuf, waehleAntwortregeln } from '@/lib/chat/antwortregeln'
import { einstellungenAusAdresse, regelsatzAusAdresse } from '@/lib/chat/einstellungen-aus-adresse'
import { ANSWER_LENGTH_ZOD_ENUM } from '@/lib/chat/constants'
import { rekonstruierePrompt } from '@/lib/chat/prompt-rekonstruktion'

const koerperSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  answerLength: ANSWER_LENGTH_ZOD_ENUM,
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }) {
  const gated = explorerGate(request)
  if (gated) return gated

  const { libraryId } = await params
  try {
    const { userId } = await auth()
    const userEmail = (await currentUser())?.emailAddresses?.[0]?.emailAddress
    const ctx = await loadLibraryChatContext(userEmail || '', libraryId)
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const koerper = koerperSchema.safeParse(await request.json().catch(() => null))
    if (!koerper.success) return NextResponse.json({ error: 'Ungültige Anfrage' }, { status: 400 })

    const adresse = new URL(request.url).searchParams
    // Ein unbekannter Regelsatz ist ein Fehler des Aufrufers — wie beim Stream ein 400 mit Grund.
    try {
      waehleAntwortregeln(ctx.chat, regelsatzAusAdresse(adresse))
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
    }

    const facetDefs = parseFacetDefs(ctx.library)
    const e = einstellungenAusAdresse(adresse, ctx.chat)
    const uiLocale = getLocale(undefined, request.cookies.get('locale')?.value, request.headers.get('accept-language') || undefined)
    const teile = rekonstruierePrompt(
      {
        question: koerper.data.message,
        answerLength: koerper.data.answerLength,
        targetLanguage: e.targetLanguage,
        character: e.character,
        accessPerspective: e.accessPerspective,
        socialContext: e.socialContext,
        genderInclusive: e.genderInclusive,
        facetsSelected: facettenAusAdresse(adresse, facetDefs),
        antwortregeln: loeseAntwortregelnAuf(e.antwortregeln, facetDefs),
      },
      facetDefs,
      uiLocale,
    )
    return NextResponse.json({ status: 'ok', teile })
  } catch (error) {
    console.error('[api/chat/prompt-vorschau] POST error', { error: error instanceof Error ? error.message : String(error), libraryId })
    return NextResponse.json({ error: 'Interner Fehler' }, { status: 500 })
  }
}
