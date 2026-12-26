/**
 * @fileoverview Wer fragt an? E-Mail der angemeldeten Person fuer Route-Handler.
 *
 * Die Identitaet kommt NUR aus der Sitzung (Clerk bzw. lokaler Besitzer im
 * Modus `lokal`), nie aus Query, Body oder Header. Aufrufe ohne Sitzung haben
 * eigene, gepruefte Wege: Server-Code nimmt `getServerProvider`,
 * Integrationstests und Jobs das interne Token.
 */

import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from './user-email'

export interface SitzungsPerson {
  /** `null`: niemand angemeldet oder das Konto hat keine E-Mail-Adresse. */
  email: string | null
  isAuthenticated: boolean
}

export async function sitzungsPerson(): Promise<SitzungsPerson> {
  const { userId } = await auth()
  if (!userId) return { email: null, isAuthenticated: false }
  // Dieselbe Adresse, die der Client anzeigt (primaere, sonst erste).
  const email = getPreferredUserEmail(await currentUser())
  return { email: email || null, isAuthenticated: true }
}
