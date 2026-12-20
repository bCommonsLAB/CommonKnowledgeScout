/**
 * @fileoverview Zugang der Routen unter `/api/library/[libraryId]/website-seite/*`
 * (Welle BR4): Anmeldung, E-Mail, Recht „mitgestalten“ — an EINER Stelle.
 *
 * @description
 * Mitgestalten = Besitzerin oder aktive Co-Creator-Rolle (`isCoCreatorOrOwner`,
 * ADR 0011); Leserinnen und Fremde bekommen 403, auch bei oeffentlicher Library.
 * Die Pruefung laeuft bei JEDEM Aufruf neu auf dem Server — der Knopf in der
 * Oberflaeche ist nur Anzeige.
 *
 * @module website-seite
 */

import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'

export type Zugang = { ok: true; userEmail: string; darf: boolean } | { ok: false; antwort: NextResponse }

/** Angemeldet? Liefert die E-Mail und ob die Person mitgestalten darf. */
export async function zugangPruefen(libraryId: string): Promise<Zugang> {
  const { userId } = await auth()
  if (!userId) return { ok: false, antwort: NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 }) }
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return { ok: false, antwort: NextResponse.json({ error: 'Benutzer-E-Mail nicht verfügbar' }, { status: 403 }) }
  return { ok: true, userEmail, darf: await isCoCreatorOrOwner(libraryId, userEmail) }
}

export type MitgestaltenZugang =
  | { ok: true; userEmail: string; library: Library }
  | { ok: false; antwort: NextResponse }

/** Wie {@link zugangPruefen}, aber 403 ohne Recht und 404 ohne Library. */
export async function mitgestaltenZugang(libraryId: string): Promise<MitgestaltenZugang> {
  const zugang = await zugangPruefen(libraryId)
  if (!zugang.ok) return zugang
  if (!zugang.darf) {
    return { ok: false, antwort: NextResponse.json({ error: 'Seiten prüfen und veröffentlichen dürfen Besitzerin und Co-Creators.' }, { status: 403 }) }
  }
  const library = await LibraryService.getInstance().getLibrary(zugang.userEmail, libraryId)
  if (!library) return { ok: false, antwort: NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 }) }
  return { ok: true, userEmail: zugang.userEmail, library }
}

/** `sourceId` aus dem Body; `null` bei fehlendem oder falschem Feld. */
export async function sourceIdAusBody(request: Request): Promise<{ sourceId: string; body: Record<string, unknown> } | null> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const sourceId = typeof body?.sourceId === 'string' ? body.sourceId.trim() : ''
  return sourceId && body ? { sourceId, body } : null
}
