/**
 * @fileoverview Felder eines veröffentlichten Eintrags pflegen
 * (ADR 0011, Nachtrag 30.12.2026).
 *
 * GET   /api/library/[libraryId]/feldpflege?fileId=…
 *       → { felder: PflegeFeldStand[] }
 * PATCH /api/library/[libraryId]/feldpflege
 *       Body: { fileId, felder: { [key]: { bisher, neu } } } → PflegeErgebnis
 *
 * Owner, Co-Creators und Mitwirkende mit Zusatz „Feldpflege“. Mitwirkende
 * arbeiten dabei mit dem Speicherzugang des Owners, aber nur über diese Route
 * und nur an den freigegebenen Feldern. Wer was geändert hat, steht im
 * Aktions-Protokoll.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { FeldpflegeFehler } from '@/lib/feldpflege/fehler'
import { lesePflegeFelder, speicherePflegeFelder } from '@/lib/feldpflege/speichern'
import { mitProtokoll } from '@/lib/mcp/protokoll'
import { darfFelderPflegen } from '@/lib/repositories/library-feldpflege'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'

export const runtime = 'nodejs'

const EINGABE = z.object({
  fileId: z.string().min(1),
  felder: z.record(z.object({ bisher: z.string(), neu: z.string().max(1000) })),
})

type Zugang = { library: Library; userEmail: string; speicherVon: string }

async function pruefeZugang(libraryId: string): Promise<Zugang | NextResponse> {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })
  if (!(await darfFelderPflegen(libraryId, userEmail))) {
    return (await canReadLibrary(libraryId, userEmail))
      ? NextResponse.json({ error: 'Felder ändern dürfen Owner, Co-Creators und Mitwirkende mit dem Zusatz „Feldpflege“.', code: 'stufe_feldpflege' }, { status: 403 })
      : NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
  }
  const service = LibraryService.getInstance()
  const library = await service.getLibrary(userEmail, libraryId)
  if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
  if (await isCoCreatorOrOwner(libraryId, userEmail)) return { library, userEmail, speicherVon: userEmail }
  const owner = await service.findOwnerEmailForLibraryId(libraryId)
  if (!owner) throw new Error(`Library ${libraryId} hat keinen Owner`)
  return { library, userEmail, speicherVon: owner }
}

async function antworte(was: string, libraryId: string, fn: (zugang: Zugang) => Promise<object>): Promise<NextResponse> {
  try {
    const zugang = await pruefeZugang(libraryId)
    if (zugang instanceof NextResponse) return zugang
    return NextResponse.json(await fn(zugang), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof FeldpflegeFehler) {
      if (error.cause) console.error(`[feldpflege] ${was}:`, error.cause)
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error(`[feldpflege] ${was} fehlgeschlagen:`, error)
    return NextResponse.json({ error: `${was} hat nicht geklappt. Bitte später noch einmal versuchen.` }, { status: 500 })
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  return antworte('Felder laden', libraryId, async ({ library, speicherVon }) => {
    const fileId = request.nextUrl.searchParams.get('fileId')?.trim()
    if (!fileId) throw new FeldpflegeFehler('fileId ist erforderlich', 'ungueltig')
    return { felder: await lesePflegeFelder(library, fileId, speicherVon) }
  })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  return antworte('Speichern', libraryId, async ({ library, userEmail, speicherVon }) => {
    const eingabe = EINGABE.safeParse(await request.json().catch(() => null))
    if (!eingabe.success) throw new FeldpflegeFehler('Erwartet: fileId und felder mit bisher und neu', 'ungueltig')
    const { fileId, felder } = eingabe.data
    return mitProtokoll(
      { werkzeug: 'feldpflege', libraryId, akteur: userEmail, begruendung: 'Felder in der Galerie gepflegt', sourceId: fileId, kanal: 'app' },
      () => speicherePflegeFelder(library, fileId, felder, speicherVon),
    )
  })
}
