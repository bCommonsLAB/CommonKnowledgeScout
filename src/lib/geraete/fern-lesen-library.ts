/**
 * @fileoverview Fern-Aufruf `library.lesen` (Welle H2): Steckbrief einer Library.
 *
 * Das Geraet braucht die Library, um sie zu oeffnen (Galerie-Texte,
 * Facetten, Chat-Einstellungen). Es bekommt dieselbe Sicht wie der Browser
 * einer angemeldeten Person (`toClientLibraries`): Geheimnisse maskiert,
 * Zugangsdaten des Speichers bleiben an der Verbindung der Besitzerin.
 * Dazu die Rolle der Person in dieser Library.
 */
import 'server-only'
import { LibraryService } from '@/lib/services/library-service'
import type { FernRolle } from './fern-typen'
import { libraryAus, type FernEintrag } from './fern-eintrag'

async function rolleDerPerson(userEmail: string, libraryId: string): Promise<FernRolle> {
  const service = LibraryService.getInstance()
  if (await service.isOwner(userEmail, libraryId)) return 'owner'
  const geteilt = (await service.getSharedLibrariesForUser(userEmail)).find((l) => l.id === libraryId)
  if (!geteilt) throw new Error(`Rolle der Person in Library ${libraryId} nicht bestimmbar.`)
  return geteilt.accessRole
}

export const FERN_LESEN_LIBRARY: Record<string, FernEintrag> = {
  'library.lesen': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const library = libraryAus(k)
      const [client] = LibraryService.getInstance().toClientLibraries([library])
      return { library: client, rolle: await rolleDerPerson(k.person.userEmail, library.id) }
    },
  },
}
