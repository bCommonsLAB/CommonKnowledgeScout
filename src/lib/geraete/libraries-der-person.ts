/**
 * @fileoverview Aufruf `libraries.meine` der Fern-Route (Welle O4, H1).
 *
 * Welche Libraries eine Person an dieser Web-Instanz sieht, entscheidet die
 * bestehende Pruefung, genau wie `GET /api/libraries`: eigene Libraries
 * (Besitzerin), Mitgliedschaften (Co-Creator) und freigegebene Zugriffs-
 * anfragen (Leserin). Sie laeuft bei JEDEM Aufruf neu; verliert die Person
 * ihre Mitgliedschaft, fehlt die Library beim naechsten Abruf.
 *
 * Ans Geraet geht nur, was die Liste braucht: Kennung, Name, Rolle. Keine
 * Einstellungen, keine Speicher-Pfade, keine Zugangsdaten.
 */
import 'server-only'
import { LibraryService } from '@/lib/services/library-service'
import type { FernLibrary } from './fern-typen'

export async function librariesDerPerson(userEmail: string): Promise<FernLibrary[]> {
  const service = LibraryService.getInstance()
  const eigene = await service.getUserLibraries(userEmail)
  const geteilte = await service.getSharedLibrariesForUser(userEmail)
  return [
    ...eigene.map((lib) => ({ id: lib.id, label: lib.label, rolle: 'owner' as const })),
    ...geteilte.map((lib) => ({ id: lib.id, label: lib.label, rolle: lib.accessRole })),
  ]
}
