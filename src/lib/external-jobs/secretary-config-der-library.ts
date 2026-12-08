/**
 * @fileoverview Secretary-Konfiguration einer Library samt Zugang des Geraets (E10, 08.12.2026).
 *
 * Laedt nur die Eingaben und ruft dann `resolveLibrarySecretaryConfig`, die
 * einzige Aufloesung. Fuer eine Library in der eigenen Datenbank aendert sich
 * nichts. Fuer eine Library an einer verbundenen Web-Instanz kommen der von
 * Hand eingetragene und der uebernommene Zugang dieses Geraets dazu (Wahl
 * ueber `waehleUmsetzung`, kein eigenes Fragen nach dem Datenort).
 *
 * Wer kuenftig Auftraege einer verbundenen Library auf dem Geraet ausfuehrt
 * (Welle H4b), holt die Konfiguration hier — an ALLEN Stellen zugleich
 * (Start, Rueckruf, Archiv-Download), sonst entsteht wieder der Konfig-Drift,
 * den `secretary-url.ts` beschreibt.
 */
import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { geraetSecretaryZugaenge } from '@/lib/verbindung/secretary-zugang'
import type { GeraetSecretaryZugaenge } from './secretary-geraet'
import {
  resolveLibrarySecretaryConfig,
  type LibraryLikeForSecretaryConfig,
  type ResolvedLibrarySecretaryConfig,
} from './secretary-url'

export async function secretaryConfigDerLibrary(
  library: LibraryLikeForSecretaryConfig & { id: string },
): Promise<ResolvedLibrarySecretaryConfig> {
  const laden = await waehleUmsetzung<() => Promise<GeraetSecretaryZugaenge | undefined>>(
    {
      mongodb: () => async () => undefined,
      postgres: () => async () => undefined,
      webInstanz: (ort) => () => geraetSecretaryZugaenge(ort.libraryId),
    },
    { libraryId: library.id },
  )
  return resolveLibrarySecretaryConfig(library, await laden())
}
