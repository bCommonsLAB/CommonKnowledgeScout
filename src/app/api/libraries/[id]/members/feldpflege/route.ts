/**
 * @fileoverview Zusatz „Feldpflege“ an einer Mitgliedschaft setzen
 * (ADR 0011, Nachtrag 30.12.2026).
 *
 * PATCH /api/libraries/[id]/members/feldpflege
 * Body: { email: string, feldpflege: boolean }
 *
 * Nur der Owner ändert eine bestehende Mitgliedschaft. Co-Creators vergeben den
 * Zusatz beim Einladen (`…/invites`).
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { FeldpflegeZusatzFehler, setzeFeldpflege } from '@/lib/repositories/library-feldpflege'
import { canReadLibrary, isLibraryOwner } from '@/lib/repositories/library-members-repo'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: libraryId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const userEmail = getPreferredUserEmail(await currentUser())
  if (!userEmail) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })

  if (!(await isLibraryOwner(libraryId, userEmail))) {
    return (await canReadLibrary(libraryId, userEmail))
      ? NextResponse.json({ error: 'Die Feldpflege an Mitgliedern ändert nur der Owner.', code: 'stufe_owner' }, { status: 403 })
      : NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
  }

  const body = (await request.json().catch(() => null)) as { email?: unknown; feldpflege?: unknown } | null
  if (typeof body?.email !== 'string' || !body.email.trim()) {
    return NextResponse.json({ error: 'E-Mail-Adresse ist erforderlich' }, { status: 400 })
  }
  if (typeof body.feldpflege !== 'boolean') {
    return NextResponse.json({ error: 'feldpflege muss true oder false sein' }, { status: 400 })
  }

  try {
    const member = await setzeFeldpflege(libraryId, body.email.trim(), body.feldpflege)
    return NextResponse.json({ email: member.userEmail, feldpflege: member.feldpflege === true })
  } catch (error) {
    if (error instanceof FeldpflegeZusatzFehler) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[API] Fehler beim Setzen der Feldpflege:', error)
    return NextResponse.json({ error: 'Die Feldpflege konnte nicht gespeichert werden' }, { status: 500 })
  }
}
