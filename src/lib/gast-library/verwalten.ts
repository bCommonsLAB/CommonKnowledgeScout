/** „Gäste in meinem Speicher“: Liste, beenden, wieder erlauben; dazu der Hinweis fuer den Gast. */

import 'server-only'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { ladeGastgeber, ladeGastVermerk, listeGastVermerke, setzeGastEnde, type GastVermerk } from '@/lib/repositories/gast-speicher-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { GastAktion, GastgeberAnsicht, GastHinweis } from '@/types/gast-library'
import type { Library } from '@/types/library'
import { GastFehler } from './fehler'
import { ladeEinstellung } from './gastgeber'
import { ladeGastPersonen } from './person-ordner'
import { fuerFremdeSichtbar, merkeGastEreignis } from './meldungen'

/** Vermerke, deren Library es gibt und die noch beim Gastgeber liegt (der Gast kann umgezogen sein). */
async function gaesteVon(gastgeber: string): Promise<Array<{ vermerk: GastVermerk; library: Library }>> {
  const alle = await Promise.all((await listeGastVermerke(gastgeber)).map(async (vermerk) => ({
    vermerk, library: await LibraryService.getInstance().getLibraryById(vermerk._id),
  })))
  return alle.flatMap(({ vermerk, library }) => (library && library.storageConnectionId === vermerk.verbindungId ? [{ vermerk, library }] : []))
}

export async function ladeGastgeberAnsicht(email: string): Promise<GastgeberAnsicht> {
  const [einstellung, gaeste] = await Promise.all([ladeEinstellung(email), gaesteVon(email)])
  const [namen, personen] = await Promise.all([clerkNamen(gaeste.map((g) => g.vermerk.gast)), einstellung.an ? ladeGastPersonen(email) : []])
  return {
    einstellung, personen,
    gaeste: gaeste.map(({ vermerk, library }) => ({
      libraryId: library.id, library: library.label, gast: namen.get(vermerk.gast) ?? vermerk.gast, ordner: vermerk.pfad,
      angelegtAm: new Date(vermerk.angelegtAm).toISOString(), beendetAm: vermerk.beendetAm ? new Date(vermerk.beendetAm).toISOString() : null,
      oeffentlich: fuerFremdeSichtbar(library),
    })),
  }
}

export function leseAktion(roh: unknown): GastAktion {
  const aktion = roh && typeof roh === 'object' ? (roh as Record<string, unknown>).aktion : undefined
  if (aktion !== 'beenden' && aktion !== 'erlauben') throw new GastFehler('Unbekannte Aktion', 400)
  return aktion
}

/** Gilt sofort: Jeder Zugriff fragt den Vermerk neu. Die Dateien bleiben, wo sie sind. */
export async function aendereGast(email: string, libraryId: string, aktion: GastAktion): Promise<GastgeberAnsicht> {
  const treffer = (await gaesteVon(email)).find((g) => g.library.id === libraryId)
  if (!treffer) throw new GastFehler('Diese Library ist kein Gast in deinem Speicher.', 404)
  if (await setzeGastEnde(email, libraryId, aktion === 'beenden')) {
    // Die Aenderung gilt schon; eine Nachricht, die sich nicht vormerken laesst, nimmt sie nicht zurueck.
    try {
      await merkeGastEreignis(treffer.vermerk, treffer.library.label, { was: aktion === 'beenden' ? 'beendet' : 'erlaubt' })
    } catch (error) {
      console.error('[gast-library] Nachricht an den Gast nicht vorgemerkt:', { libraryId, fehler: error instanceof Error ? error.message : String(error) })
    }
  }
  return ladeGastgeberAnsicht(email)
}

/** Wofuer eine Speicher-Verbindung noch gebraucht wird, bevor man sie loescht. */
export async function gaesteAufVerbindung(email: string, verbindungId: string): Promise<string[]> {
  const [gaeste, gastgeber] = await Promise.all([gaesteVon(email), ladeGastgeber(email)])
  return [
    ...gaeste.filter((g) => g.vermerk.verbindungId === verbindungId && !g.vermerk.beendetAm).map((g) => `Gast-Library „${g.library.label}“`),
    ...(gastgeber?.an && gastgeber.verbindungId === verbindungId ? ['Einstellung „Gäste in meinem Speicher“'] : []),
  ]
}

/** Nur fuer die Person, der die Library gehoert. */
export async function ladeGastHinweis(email: string, libraryId: string): Promise<GastHinweis | null> {
  const service = LibraryService.getInstance()
  if (!(await service.isOwner(email, libraryId))) throw new GastFehler('Bibliothek nicht gefunden', 404)
  const [vermerk, library] = await Promise.all([ladeGastVermerk(libraryId), service.getLibraryById(libraryId)])
  if (!vermerk || library?.storageConnectionId !== vermerk.verbindungId) return null
  const namen = await clerkNamen([vermerk.gastgeberKonto])
  return { gastgeber: namen.get(vermerk.gastgeberKonto) ?? null, beendetAm: vermerk.beendetAm ? new Date(vermerk.beendetAm).toISOString() : null }
}
