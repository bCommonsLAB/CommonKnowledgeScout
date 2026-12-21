/**
 * @fileoverview Zusatz „Prozessbegleitung“ an einer Mitgliedschaft setzen
 * (Vorhaben 5, Welle BR6).
 *
 * PATCH /api/libraries/[id]/members/prozessbegleitung
 * Body Owner:           { email: string,   prozessbegleitung: boolean }
 * Body Begleitung:      { kennung: string, prozessbegleitung: boolean }
 *
 * Owner-Entscheide 21.12.2026: Owner UND Prozessbegleitung (`darfEinrichten`)
 * setzen und entfernen den Zusatz — nur an aktiven Co-Creators; jede andere
 * Rolle oder eine offene Einladung → 400 mit Klartext. Die Begleitung kennt
 * keine E-Mail-Adressen: Sie nennt das Mitglied ueber die undurchsichtige
 * Kennung aus `GET …/members`, und weder Antwort noch Fehlertext enthalten
 * eine Adresse. Rollen aendern, einladen, entfernen bleibt bei Owner bzw.
 * Moderation (eigene Routen); die Moderation vergibt den Zusatz nicht.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { canReadLibrary, isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { darfEinrichten, ProzessbegleitungFehler, setzeProzessbegleitung } from '@/lib/repositories/library-prozessbegleitung'
import { emailZurKennung } from '@/lib/library-access/mitglieder-fuer-begleitung'

interface ProzessbegleitungBody {
  email?: unknown
  kennung?: unknown
  prozessbegleitung?: unknown
}

const istText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: libraryId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })

  if (!(await darfEinrichten(libraryId, userEmail))) {
    if (!(await canReadLibrary(libraryId, userEmail))) {
      return NextResponse.json({ error: 'Kein Zugriff auf diese Library' }, { status: 403 })
    }
    return NextResponse.json(
      { error: 'Die Prozessbegleitung vergeben der Owner und die Prozessbegleitung der Library.', code: 'stufe_einrichten' },
      { status: 403 },
    )
  }
  const istOwner = await isLibraryOwner(libraryId, userEmail)

  const body = (await request.json()) as ProzessbegleitungBody
  if (typeof body.prozessbegleitung !== 'boolean') {
    return NextResponse.json({ error: 'prozessbegleitung muss true oder false sein' }, { status: 400 })
  }
  if (istText(body.email) === istText(body.kennung)) {
    return NextResponse.json({ error: 'Genau eines von email oder kennung angeben' }, { status: 400 })
  }
  // Die Begleitung sieht keine Adressen — sie darf das Mitglied auch nicht per Adresse ansprechen.
  if (!istOwner && istText(body.email)) {
    return NextResponse.json({ error: 'Als Prozessbegleitung das Mitglied ueber die kennung aus der Personenliste angeben' }, { status: 400 })
  }

  try {
    if (istText(body.email)) {
      const member = await setzeProzessbegleitung(libraryId, body.email.trim(), body.prozessbegleitung)
      return NextResponse.json({ member })
    }
    const kennung = (body.kennung as string).trim()
    const email = await emailZurKennung(libraryId, kennung)
    if (!email) return NextResponse.json({ error: 'Dieses Mitglied gibt es in der Library nicht' }, { status: 404 })
    const member = await setzeProzessbegleitung(libraryId, email, body.prozessbegleitung, 'Dieses Mitglied')
    // Antwort ohne Adresse (Owner-Entscheid 21.12.2026).
    return NextResponse.json({ kennung, prozessbegleitung: member.prozessbegleitung === true })
  } catch (error) {
    if (error instanceof ProzessbegleitungFehler) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[API] Fehler beim Setzen der Prozessbegleitung:', error)
    return NextResponse.json({ error: 'Die Prozessbegleitung konnte nicht gespeichert werden' }, { status: 500 })
  }
}
