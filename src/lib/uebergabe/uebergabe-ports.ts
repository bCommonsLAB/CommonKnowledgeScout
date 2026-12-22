/**
 * @fileoverview Echte Ports fuer `uebergibFamilie` (Welle BR7, vorher im Werkzeug
 * `familie_uebergeben` verdrahtet): MongoDB beider Libraries, Sync-Laeufe,
 * Segmente, der Weg von `quelle_verwerfen`.
 *
 * @module uebergabe
 */
import 'server-only'
import { baueAdresse } from '@/lib/library-adresse/adresse'
import { getShadowTwinsBySourceIds, setzeQuellkennung } from '@/lib/repositories/shadow-twin-repo'
import { legeTwinInZielAn } from '@/lib/repositories/shadow-twin-uebergabe'
import { getTranscriptSegments, saveTranscriptSegments } from '@/lib/repositories/transcript-segments-repo'
import { verwirfQuelle } from '@/lib/shadow-twin/quelle-verwerfen'
import { runLibrarySync } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import type { TransferPorts } from '@/lib/shadow-twin/transfer-family'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

export function bauePorts(args: {
  userEmail: string
  von: Library
  providerVon: StorageProvider
  /** Slug der Ziel-Library; null = keine Adresse (z. B. geteilte Library, siehe bibliotheken_auflisten). */
  slugNach: string | null
}): TransferPorts {
  const { userEmail, von, providerVon, slugNach } = args
  return {
    ladeTwin: async (libraryId, id) => (await getShadowTwinsBySourceIds({ libraryId, sourceIds: [id] })).get(id) ?? null,
    importiere: async (libraryId, id) => { await runLibrarySync({ libraryId, userEmail, mode: 'repair', preset: 'import', scope: { sourceIds: [id] } }) },
    exportiere: async (libraryId, id) => { await runLibrarySync({ libraryId, userEmail, mode: 'repair', preset: 'export', scope: { sourceIds: [id] } }) },
    legeTwinAn: (a) => legeTwinInZielAn({ ...a, userEmail }),
    kopiereSegmente: async (vonLib, vonId, nachLib, nachId) => {
      const seg = await getTranscriptSegments({ libraryId: vonLib, sourceId: vonId })
      if (!seg) return false
      await saveTranscriptSegments({
        libraryId: nachLib, sourceId: nachId, targetLanguage: seg.targetLanguage, jobId: seg.jobId,
        llmModel: seg.llmModel, dataLanguage: seg.dataLanguage, segments: seg.segments, translatedChunks: seg.translatedChunks ?? null,
      })
      return true
    },
    setzeKennung: async (libraryId, id, quellkennung) => { await setzeQuellkennung({ libraryId, sourceId: id, quellkennung }) },
    // Nur bei herkunft: verwerfen erreicht; die Stufe owner in A hat `pruefeUebergabeRechte` vorher verlangt.
    verwirf: async (id) => (await verwirfQuelle({ library: von, libraryId: von.id, userEmail, provider: providerVon, sourceId: id })).klaerOrdner,
    adresseInZiel: (pfad) => (slugNach === null ? null : baueAdresse({ slug: slugNach, pfad })),
    jetzt: () => new Date().toISOString(),
  }
}
