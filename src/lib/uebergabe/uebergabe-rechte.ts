/**
 * @fileoverview Wer darf eine Quelle samt Familie in eine andere Library geben?
 * (Vorhaben 5, Welle BR7; Owner-Entscheid 21.12.2026)
 *
 * EINE Stelle fuer Bruecke (`familie_uebergeben`) und App (Aktion „In eine
 * andere Library kopieren …“). Die Regel:
 *
 * - **Ziel (B):** `mitgestalten` — Owner oder Co-Creator. Wer in B mitredet,
 *   darf dort einen Beitrag ablegen.
 * - **Herkunft (A), `herkunft: behalten` (Kopie):** `mitgestalten` — Quelle und
 *   Twins lesen und die Verweis-Datei schreiben. Im Ich-Raum ist man Owner.
 * - **Herkunft (A), `herkunft: verwerfen`:** `owner` — das Original wird in A
 *   nach „zu klären“ verschoben; das bleibt der Gastgeberin von A vorbehalten.
 *
 * Geprueft wird ueber `libraryMitStufe` (dieselbe Pruefung wie die Weiche der
 * Bruecke, BR1). Fehlt eine Stufe, nennt der Fehler die Library, die Stufe und
 * die Rolle der Person dort; kein stilles Herabstufen (z. B. verwerfen → behalten).
 *
 * @module uebergabe
 */
import 'server-only'
import { libraryMitStufe } from '@/lib/mcp/werkzeug-rechte-pruefen'
import type { LibraryStufe } from '@/lib/mcp/werkzeug-rechte'
import type { Herkunft } from '@/lib/shadow-twin/verweis-datei'
import type { Library } from '@/types/library'

/** Was die Herkunft in A verlangt. */
export function stufeInHerkunft(herkunft: Herkunft): LibraryStufe {
  switch (herkunft) {
    case 'behalten':
      return 'mitgestalten'
    case 'verwerfen':
      return 'owner'
    default: {
      const unbekannt: never = herkunft
      throw new Error(`Unbekannte Herkunft einer Übergabe: ${String(unbekannt)} (gültig: behalten, verwerfen)`)
    }
  }
}

export interface UebergabeLibraries {
  von: Library
  nach: Library
}

/**
 * Prueft beide Libraries und liefert sie zurueck; wirft mit Klartext.
 * Reihenfolge: zuerst das Ziel, dann die Herkunft — so sagt eine Leserin in B
 * zuerst, dass sie dort nicht ablegen darf.
 */
export async function pruefeUebergabeRechte(args: {
  userEmail: string
  vonLibraryId: string
  nachLibraryId: string
  herkunft: Herkunft
}): Promise<UebergabeLibraries> {
  const { userEmail, vonLibraryId, nachLibraryId, herkunft } = args
  if (vonLibraryId === nachLibraryId) throw new Error('Ziel ist dieselbe Library — dafuer gibt es familie_umziehen')
  const nach = await libraryMitStufe('mitgestalten', userEmail, nachLibraryId, 'Übergeben in eine andere Library (Ziel-Library)')
  const was = herkunft === 'verwerfen'
    ? 'Übergeben mit herkunft: verwerfen (das Original in der Herkunfts-Library nach „zu klären“ verschieben)'
    : 'Übergeben als Kopie (Herkunfts-Library: Quelle lesen, Verweis-Datei schreiben)'
  const von = await libraryMitStufe(stufeInHerkunft(herkunft), userEmail, vonLibraryId, was)
  return { von, nach }
}

/**
 * P3 (Owner-Entscheid 22.12.2026): Wer eine Kopie nach B gibt, darf GENAU diese
 * Kopie gleich in Galerie und Suche aufnehmen — ohne Stufe `einrichten`, aber
 * nie den ganzen Index. Gebunden an die Quellen der laufenden Uebergabe
 * (`uebergebeneSourceIds`) und an `mitgestalten` in B. Wirft mit Klartext.
 */
export async function pruefeAufnahmeRecht(args: {
  userEmail: string
  nachLibraryId: string
  sourceId: string
  uebergebeneSourceIds: readonly string[]
}): Promise<void> {
  const { userEmail, nachLibraryId, sourceId, uebergebeneSourceIds } = args
  if (!uebergebeneSourceIds.includes(sourceId)) {
    throw new Error(
      `Aufnehmen ohne Stufe „einrichten“ gilt nur für die eben übergebene Kopie — ${sourceId} gehört nicht zu dieser Übergabe. `
      + 'Andere Dokumente nimmt die Prozessbegleitung oder der Owner mit index_aktualisieren auf.',
    )
  }
  await libraryMitStufe('mitgestalten', userEmail, nachLibraryId, 'Übergebene Kopie in Galerie und Suche aufnehmen (Ziel-Library)')
}
