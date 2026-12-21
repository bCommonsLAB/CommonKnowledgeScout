/**
 * @fileoverview Wohin kann eine Person eine Quelle als Kopie geben? (Welle BR7)
 *
 * Dieselbe Liste wie `bibliotheken_auflisten` (BR1): eigene und geteilte
 * Libraries mit ihren Stufen. Ziel ist jede Library mit `mitgestalten`
 * ausser der Herkunft selbst. Leserinnen-Libraries erscheinen nicht.
 *
 * @module uebergabe
 */
import 'server-only'
import { bibliothekenDerPerson } from '@/lib/mcp/bibliotheken-liste'

export interface KopierZiel {
  id: string
  name: string
  rolle: 'owner' | 'co-creator'
}

export async function zieleFuerKopie(userEmail: string, vonLibraryId: string): Promise<KopierZiel[]> {
  const ziele: KopierZiel[] = []
  for (const lib of await bibliothekenDerPerson(userEmail)) {
    if (lib.id === vonLibraryId || !lib.stufen.includes('mitgestalten')) continue
    if (lib.rolle === 'reader') throw new Error(`Library ${lib.id}: Rolle reader mit Stufe mitgestalten — Widerspruch in bibliothekenDerPerson`)
    ziele.push({ id: lib.id, name: lib.name, rolle: lib.rolle })
  }
  return ziele.sort((a, b) => a.name.localeCompare(b.name, 'de'))
}
