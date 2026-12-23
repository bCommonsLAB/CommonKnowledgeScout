/**
 * Darf der aktuelle Besucher eine passwortgeschuetzte Library sehen?
 *
 * EINE Regel fuer alle Wege, auf denen Fremde eine oeffentliche Library
 * erreichen (`loadLibraryChatContext` und die wenigen Routen daneben). Sie gilt
 * nur fuer Besucher: Owner, Mitglieder und freigegebene Personen kommen ueber
 * ihren Lesezugang und brauchen kein Passwort.
 *
 * Im Zweifel zu: Ist der Schutz an, aber kein Pruefwert da (z. B. aus
 * `library.json` aufgebaut, die nie Geheimnisse traegt), kommt niemand mit
 * Passwort hinein, bis der Owner es neu setzt.
 */

import { cookies } from 'next/headers'
import type { Library } from '@/types/library'
import { pruefeZugang, zugangsCookieName } from './passwort-hash'

type MitPasswort = Pick<Library, 'id' | 'config'>

export function istPasswortGeschuetzt(library: MitPasswort): boolean {
  return library.config?.publicPublishing?.passwordProtected === true
}

/** Liest das Zugangs-Cookie der laufenden Anfrage; ausserhalb einer Anfrage gibt es keines. */
async function zugangsCookie(libraryId: string): Promise<string | undefined> {
  let speicher: Awaited<ReturnType<typeof cookies>>
  try {
    speicher = await cookies()
  } catch (error) {
    // Next steuert mit solchen Fehlern (`digest`) das Rendern — die gehoeren Next.
    if (error && typeof error === 'object' && 'digest' in error) throw error
    // Kein Anfrage-Kontext (Skript, Auftrag): kein Besucher, also kein Zugang.
    console.warn('[besucher-zugang] Kein Anfrage-Kontext, Zugang verweigert:', error instanceof Error ? error.message : String(error))
    return undefined
  }
  return speicher.get(zugangsCookieName(libraryId))?.value
}

/** `true` ohne Schutz oder mit gueltigem Zugangs-Cookie. */
export async function besucherDarfLesen(library: MitPasswort): Promise<boolean> {
  if (!istPasswortGeschuetzt(library)) return true
  const hash = library.config?.publicPublishing?.passwordHash
  if (!hash) {
    console.error(`[besucher-zugang] Library ${library.id}: Passwortschutz an, aber kein Passwort hinterlegt — gesperrt`)
    return false
  }
  return pruefeZugang(await zugangsCookie(library.id), library.id, hash)
}
