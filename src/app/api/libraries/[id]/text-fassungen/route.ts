/**
 * GET/PUT /api/libraries/[id]/text-fassungen?sprache=<locale>
 *
 * Fassungen aller Besucher-Texte einer Library je Oberflaechensprache (ADR 0014):
 * GET liefert eine Zeile je Text (Ort, Grundtext, Fassung), PUT setzt nur
 * Fassungen ({ sprache, fassungen: { <ort>: text } }, '' loescht). Grundtexte
 * und alle anderen Einstellungen bleiben unberuehrt. Stufe einrichten: Owner
 * und Prozessbegleitung (BR6); gespeichert wird im Dokument des Owners.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { z } from 'zod'
import { SUPPORTED_LOCALES } from '@ks/i18n'
import { LibraryService } from '@/lib/services/library-service'
import { FileLogger } from '@/lib/debug/logger'
import { fassungenSicht, wendeFassungenAn } from '@/lib/library-texte/fassungen-bearbeiten'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { einrichtenRechtAntwort } from '@/lib/library-access/einrichten-recht'
import { speicherEmailFuerEinrichten } from '@/lib/repositories/library-prozessbegleitung'

const SPRACHE = z.enum(SUPPORTED_LOCALES)
const PUT_BODY = z.object({ sprache: SPRACHE, fassungen: z.record(z.string(), z.string().max(4000)) }).strict()

async function ownerLibrary(libraryId: string) {
  const { userId } = await auth()
  if (!userId) return { fehler: NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 }) }
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
  if (!userEmail) return { fehler: NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 }) }
  const service = LibraryService.getInstance()
  const verweigert = await einrichtenRechtAntwort(userEmail, libraryId, 'Sprachfassungen der Library-Texte bearbeiten')
  if (verweigert) return { fehler: verweigert }
  const library = await service.getLibrary(userEmail, libraryId)
  if (!library) return { fehler: NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 }) }
  return { library, userEmail, speicherEmail: await speicherEmailFuerEinrichten(libraryId, userEmail), service }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: libraryId } = await params
    const sprache = SPRACHE.safeParse(request.nextUrl.searchParams.get('sprache'))
    if (!sprache.success) {
      return NextResponse.json({ error: `sprache muss eine von ${SUPPORTED_LOCALES.join(', ')} sein` }, { status: 400 })
    }
    const ctx = await ownerLibrary(libraryId)
    if ('fehler' in ctx) return ctx.fehler
    return NextResponse.json({ sprache: sprache.data, zeilen: fassungenSicht(ctx.library, sprache.data) })
  } catch (error) {
    FileLogger.error('text-fassungen', 'GET fehlgeschlagen', { error: error instanceof Error ? error.message : String(error) })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: libraryId } = await params
    const body = PUT_BODY.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return NextResponse.json({ error: body.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 400 })
    }
    const ctx = await ownerLibrary(libraryId)
    if ('fehler' in ctx) return ctx.fehler
    let ergebnis: ReturnType<typeof wendeFassungenAn>
    try {
      ergebnis = wendeFassungenAn(ctx.library, body.data.sprache, body.data.fassungen)
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
    }
    if (ergebnis.geaendert.length > 0) {
      const ok = await ctx.service.updateLibrary(ctx.speicherEmail, {
        ...ctx.library,
        config: {
          ...ctx.library.config,
          ...(ergebnis.publicPublishing ? { publicPublishing: ergebnis.publicPublishing } : {}),
          ...(ergebnis.chat ? { chat: ergebnis.chat } : {}),
        },
      })
      if (!ok) return NextResponse.json({ error: 'Library konnte nicht gespeichert werden' }, { status: 500 })
      await libraryDateiNachSpeichern(ctx.userEmail, ctx.library.id)
    }
    const nachher = { ...ctx.library, config: { ...ctx.library.config, publicPublishing: ergebnis.publicPublishing, chat: ergebnis.chat } }
    return NextResponse.json({ geaendert: ergebnis.geaendert, zeilen: fassungenSicht(nachher, body.data.sprache) })
  } catch (error) {
    FileLogger.error('text-fassungen', 'PUT fehlgeschlagen', { error: error instanceof Error ? error.message : String(error) })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}
