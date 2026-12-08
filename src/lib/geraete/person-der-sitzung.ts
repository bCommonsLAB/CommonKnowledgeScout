/**
 * @fileoverview E-Mail der angemeldeten Person fuer die Geraete-Routen der
 * Web-Instanz (Welle O4). Anmeldung ueber die Anmelde-Schicht (Clerk).
 */
import 'server-only'
import { NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'

/** E-Mail der Person oder eine fertige Antwort 401/400. */
export async function personDerSitzung(): Promise<string | NextResponse> {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })
  const user = await currentUser()
  const email = user ? getPreferredUserEmail(user) : ''
  if (!email) return NextResponse.json({ error: 'E-Mail der Person unbekannt' }, { status: 400 })
  return email
}
