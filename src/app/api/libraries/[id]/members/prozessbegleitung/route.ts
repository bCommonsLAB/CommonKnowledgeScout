/**
 * @fileoverview Zusatz „Prozessbegleitung“ an einer Mitgliedschaft setzen
 * (Vorhaben 5, Welle BR6).
 *
 * PATCH /api/libraries/[id]/members/prozessbegleitung
 * Body: { email: string, prozessbegleitung: boolean }
 *
 * Nur der Owner (Gastgeben) vergibt den Zusatz — auch eine Begleiterin
 * nicht (Vorschlag, Owner-Pruefpunkt im PR). Nur an aktiven Co-Creators;
 * jede andere Rolle oder eine offene Einladung → 400 mit Klartext.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { ProzessbegleitungFehler, setzeProzessbegleitung } from '@/lib/repositories/library-prozessbegleitung'

interface ProzessbegleitungBody {
  email?: unknown
  prozessbegleitung?: unknown
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: libraryId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })

  if (!(await isLibraryOwner(libraryId, userEmail))) {
    return NextResponse.json(
      { error: 'Die Prozessbegleitung vergibt nur der Owner der Library (Gastgeben).', code: 'stufe_owner' },
      { status: 403 },
    )
  }

  const body = (await request.json()) as ProzessbegleitungBody
  if (typeof body.email !== 'string' || body.email.trim() === '') {
    return NextResponse.json({ error: 'email ist Pflicht' }, { status: 400 })
  }
  if (typeof body.prozessbegleitung !== 'boolean') {
    return NextResponse.json({ error: 'prozessbegleitung muss true oder false sein' }, { status: 400 })
  }

  try {
    const member = await setzeProzessbegleitung(libraryId, body.email.trim(), body.prozessbegleitung)
    return NextResponse.json({ member })
  } catch (error) {
    if (error instanceof ProzessbegleitungFehler) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[API] Fehler beim Setzen der Prozessbegleitung:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}
