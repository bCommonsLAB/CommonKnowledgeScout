/** Anmeldung und Fehler-Antworten fuer die Einladungs-Routen, an einer Stelle. */

import 'server-only'
import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { mailPersonAus } from './einwand'
import { EinladungFehler } from './fehler'
import type { MailPerson } from './mails'

/** Fuehrt `fn` fuer die angemeldete Person aus; Antworten tragen Namen und werden nie zwischengespeichert. */
export async function mitAnmeldung(was: string, fn: (person: MailPerson) => Promise<object>): Promise<NextResponse> {
  try {
    const { userId } = await auth()
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    const user = await currentUser()
    const email = getPreferredUserEmail(user)
    if (!email) return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 })
    return NextResponse.json(await fn(mailPersonAus(user, email)), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof EinladungFehler) {
      return NextResponse.json({ error: error.message, ...(error.vorschau ? { vorschau: error.vorschau } : {}) }, { status: error.status })
    }
    console.error(`[einladung] ${was} fehlgeschlagen:`, error)
    return NextResponse.json({ error: `${was} hat nicht geklappt. Bitte später noch einmal versuchen.` }, { status: 500 })
  }
}
