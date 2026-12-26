/**
 * GET/PUT /api/libraries/[id]/website-freigabe (Teil B, 25.12.2026)
 *
 * Die drei Angaben, mit denen Owner und Co-Creators eine Website freigeben:
 * `siteEnabled`, `siteLinkVisible` und eine noch leere Adresse `slugName`.
 * Jedes andere Feld ergibt 403; die Regeln stehen in `website-freigabe.ts`.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import {
  ladeWebsiteFreigabe, pruefeFreigabeEingabe, setzeWebsiteFreigabe, WebsiteFreigabeFehler,
} from '@/lib/library-access/website-freigabe'

type Kontext = { params: Promise<{ id: string }> }

async function mitPerson(tun: (userEmail: string) => Promise<unknown>): Promise<NextResponse> {
  const { userId } = await auth()
  const userEmail = userId ? getPreferredUserEmail(await currentUser()) : null
  if (!userEmail) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  try {
    return NextResponse.json(await tun(userEmail))
  } catch (error) {
    if (error instanceof WebsiteFreigabeFehler) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[website-freigabe] Fehler:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unbekannter Fehler' }, { status: 500 })
  }
}

export async function GET(_request: NextRequest, { params }: Kontext): Promise<NextResponse> {
  const { id } = await params
  return mitPerson((userEmail) => ladeWebsiteFreigabe(userEmail, id))
}

export async function PUT(request: NextRequest, { params }: Kontext): Promise<NextResponse> {
  const { id } = await params
  const body: unknown = await request.json().catch(() => null)
  return mitPerson(async (userEmail) =>
    (await setzeWebsiteFreigabe({ userEmail, libraryId: id, eingabe: pruefeFreigabeEingabe(body) })).stand)
}
