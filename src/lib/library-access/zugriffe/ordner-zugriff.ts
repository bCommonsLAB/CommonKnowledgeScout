/**
 * Wer aus der Library kann den Ordner laut letztem Stand auch direkt oeffnen?
 * Fuer den Hinweis beim Entfernen: Der Zugang in KnowledgeScout endet, der im
 * Speicher nicht. Fragt nur den Stand, nie den Speicher.
 */

import 'server-only'
import { ladeZugriffsstand } from '@/lib/repositories/library-zugriffsstand-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { ZugriffSpeicher } from '@/lib/storage/types'
import { liegtAufRechner, ortVon } from './pruefen'
import { ordneZu } from './zuordnung'

/** Speicher je Person mit direktem Zugang; ohne Stand fragt der Dialog nichts Falsches und bleibt still. */
export async function ordnerZugriff(libraryId: string, emails: string[]): Promise<Map<string, ZugriffSpeicher>> {
  const library = await LibraryService.getInstance().getLibraryById(libraryId)
  if (!library || liegtAufRechner(library)) return new Map()
  const stand = await ladeZugriffsstand(libraryId, ortVon(library))
  if (stand?.ergebnis?.art !== 'teilweise') return new Map()
  const { ergebnis, zuordnungen } = stand
  const { bekannt } = ordneZu(ergebnis.eintraege, new Set(emails), zuordnungen)
  return new Map([...bekannt.keys()].map((email) => [email, ergebnis.speicher]))
}
