/**
 * @fileoverview Story-Perspektive je Benutzer (09.10.2026)
 *
 * @description
 * Eine Perspektive je angemeldeter Person, library-uebergreifend wie bisher im
 * localStorage. Schluessel ist die normalisierte E-Mail (Projektkonvention,
 * nicht die Clerk-ID). Das Repo prueft keine Rechte — die Route liefert nur
 * die eigene Perspektive der angemeldeten Person.
 *
 * Fassade der Domaene `user_story_perspektiven` (Welle P3): MongoDB oder
 * PostgreSQL/PGlite nach `KS_DB_MODE`, Schnittstelle in `chats-speicher.ts`.
 *
 * @module repositories
 */

import 'server-only'
import type { ProfilPerspektiveDto } from '@ks/contracts'
import { normalizeEmail } from '@/lib/auth/user-email'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { PerspektivenSpeicher } from './chats-speicher'
import { sqlPerspektiven } from './chats-sql'
import { mongoPerspektiven } from './user-story-perspektive-mongo'

function perspektiven(): Promise<PerspektivenSpeicher> {
  return waehleUmsetzung({ mongodb: mongoPerspektiven, postgres: sqlPerspektiven })
}

function email(userEmail: string): string {
  const normalisiert = normalizeEmail(userEmail)
  if (!normalisiert) throw new Error('user-story-perspektive: userEmail ist erforderlich')
  return normalisiert
}

/** Die gespeicherte Perspektive oder `null`, wenn die Person noch keine hat. */
export async function getProfilPerspektive(userEmail: string): Promise<ProfilPerspektiveDto | null> {
  const userEmailNorm = email(userEmail)
  return (await perspektiven()).lesen(userEmailNorm)
}

/** Legt die Perspektive ab (ersetzt die bisherige). */
export async function setProfilPerspektive(userEmail: string, perspektive: ProfilPerspektiveDto): Promise<void> {
  const userEmailNorm = email(userEmail)
  await (await perspektiven()).setzen(userEmailNorm, perspektive, new Date().toISOString())
}
