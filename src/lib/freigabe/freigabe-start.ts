/**
 * Server: Freigabe je Datei beim Start eines Auftrags entscheiden (E16, Wellen F1, F2).
 *
 * Die Oberflaeche bietet nur erlaubte Werte an; diese Pruefung gilt trotzdem
 * fuer jeden Aufruf der Start-Route (auch ohne Dialog, etwa im Stapel):
 * Mindest-Freigabe der Library, bestehender Twin, „intern" erst ab F3.
 * Seit F2 entscheiden auch Wege ohne Start-Route (Bruecke, Untertitel,
 * Speichern eines Twins) mit derselben Regel (`freigabeDerQuelle`).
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

/**
 * Freigabe EINER Quelle nach derselben Regel wie der Start (`freigabeFuerAuftrag`):
 * Wert des bestehenden Twins, sonst `angefragt`, sonst die Mindest-Freigabe der
 * Library. Fuer Wege, die einen Twin schreiben, ohne ueber die Start-Route zu
 * laufen (F2): So verliert ein neues Transkript den Wert des alten nicht, und
 * die Medienablage weiss, ob sie schreiben darf. Wirft `FreigabeFehler`.
 */
export async function freigabeDerQuelle(args: {
  libraryId: string
  libraryConfig: { mindestFreigabe?: unknown } | undefined
  sourceId: string
  angefragt?: unknown
}): Promise<Freigabe> {
  const entscheid = (await freigabenFuerStart({ ...args, angefragt: args.angefragt, sourceIds: [args.sourceId] })).get(args.sourceId)
  if (!entscheid) throw new FreigabeFehler(`Freigabe der Quelle ${args.sourceId} nicht entschieden.`)
  if (!entscheid.ok) throw new FreigabeFehler(entscheid.fehler)
  return entscheid.freigabe
}
