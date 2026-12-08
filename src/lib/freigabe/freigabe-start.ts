/**
 * Server: Freigabe je Datei beim Start eines Auftrags entscheiden (E16, Welle F1).
 *
 * Die Oberflaeche bietet nur erlaubte Werte an; diese Pruefung gilt trotzdem
 * fuer jeden Aufruf der Start-Route (auch ohne Dialog, etwa im Stapel):
 * Mindest-Freigabe der Library, bestehender Twin, „intern" erst ab F2.
 * Die Regeln selbst stehen in `freigabe.ts` und `freigabe-twin.ts`.
 */

import 'server-only'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { FreigabeFehler, mindestFreigabeDerLibrary, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeFuerAuftrag } from '@/lib/freigabe/freigabe-auftrag'
import { freigabeAusTwinDokument } from '@/lib/freigabe/freigabe-twin'

/** Ergebnis je Datei: der Wert fuer den Auftrag oder der Grund der Ablehnung. */
export type FreigabeEntscheid = { ok: true; freigabe: Freigabe } | { ok: false; fehler: string }

/**
 * Entscheidet die Freigabe fuer jede Quelle eines Starts.
 * Wirft `FreigabeFehler`, wenn die Mindest-Freigabe der Library selbst
 * unlesbar ist (dann ist der ganze Start ungueltig).
 */
export async function freigabenFuerStart(args: {
  libraryId: string
  libraryConfig: { mindestFreigabe?: unknown } | undefined
  angefragt: unknown
  sourceIds: readonly string[]
}): Promise<Map<string, FreigabeEntscheid>> {
  const mindest = mindestFreigabeDerLibrary(args.libraryConfig)
  const twins = await getShadowTwinsBySourceIds({ libraryId: args.libraryId, sourceIds: [...args.sourceIds] })
  const ergebnis = new Map<string, FreigabeEntscheid>()
  for (const sourceId of args.sourceIds) {
    try {
      const bestehend = freigabeAusTwinDokument(twins.get(sourceId))
      ergebnis.set(sourceId, { ok: true, freigabe: freigabeFuerAuftrag({ angefragt: args.angefragt, mindest, bestehend }) })
    } catch (err) {
      if (!(err instanceof FreigabeFehler)) throw err
      ergebnis.set(sourceId, { ok: false, fehler: err.message })
    }
  }
  return ergebnis
}
