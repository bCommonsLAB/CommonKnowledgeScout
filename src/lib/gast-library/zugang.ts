/**
 * Darf diese Library die Verbindung eines fremden Kontos nutzen? Die EINE Stelle
 * fuer diese Frage (ADR 0017): beim Speichern der Library und bei jedem Zugriff.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { ladeGastVermerk, type GastVermerk } from '@/lib/repositories/gast-speicher-repo'
import type { Library } from '@/types/library'

/** Vorerst nur Nextcloud: Bei OneDrive arbeitet auch der Browser mit den Zugangsdaten der Verbindung. */
export const GAST_SPEICHER_TYP = 'nextcloud'

export const GAST_BEENDET = 'Der Zugang zum Speicher dieser Library wurde von der Person beendet, bei der die Dateien liegen. Bitte dort nachfragen.'
export const GAST_ANDERER_ORT = 'Diese Library ist Gast im Speicher einer anderen Person. Sie kommt dort nur an ihren eigenen Ordner.'

export type GastZugang =
  | { art: 'keiner' }
  | { art: 'erlaubt'; vermerk: GastVermerk }
  | { art: 'abgelehnt'; grund: string }

/** `owner`: Konto, dem die Library gehoert bzw. gehoeren soll. */
export async function gastZugang(library: Pick<Library, 'id' | 'type' | 'path' | 'storageConnectionId'>, owner: string): Promise<GastZugang> {
  const vermerk = await ladeGastVermerk(library.id)
  if (!vermerk || vermerk.verbindungId !== library.storageConnectionId || vermerk.gast !== normalizeEmail(owner)) return { art: 'keiner' }
  if (vermerk.beendetAm) return { art: 'abgelehnt', grund: GAST_BEENDET }
  if (library.type !== GAST_SPEICHER_TYP || library.path !== vermerk.pfad) return { art: 'abgelehnt', grund: GAST_ANDERER_ORT }
  return { art: 'erlaubt', vermerk }
}
