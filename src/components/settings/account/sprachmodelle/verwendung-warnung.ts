/**
 * Bestaetigung vor dem Loeschen/Abschalten eines Modells (02.12.2026): nennt die
 * Libraries, die es noch eingestellt haben, damit keine Waisen entstehen.
 * Blockiert nicht — der Admin kann bewusst weitermachen.
 */

import { verwendungVon } from "@/lib/llm-models/modell-verwendung"
import type { ModellVerwendung } from "@/types/sprachmodell"

export type ModellAktion = "loeschen" | "abschalten"

const HOECHSTENS = 10

/** Eine Zeile je Einstellung: Library, Owner, Feld. */
export function verwendungZeile(v: ModellVerwendung): string {
  return `${v.label ?? `(ohne Namen) ${v.libraryId}`} · ${v.ownerEmail ?? "(Owner unbekannt)"} · ${v.feldName}`
}

/**
 * Text fuer `window.confirm`; null = keine Rueckfrage noetig (Abschalten eines
 * Modells, das nachweislich keine Library eingestellt hat).
 */
export function bestaetigungsText(
  aktion: ModellAktion,
  modell: { modelId: string; name: string },
  verwendungen: readonly ModellVerwendung[] | null,
  verwendungFehler: string | null,
): string | null {
  const frage = aktion === "loeschen"
    ? `„${modell.name}" (${modell.modelId}) aus der Liste löschen?`
    : `„${modell.name}" (${modell.modelId}) abschalten?`
  if (verwendungen === null) {
    return `${frage}\n\nAchtung: Nicht geprüft, ob Libraries das Modell noch eingestellt haben (${verwendungFehler ?? "Prüfung läuft noch"}).`
  }
  const treffer = verwendungVon(verwendungen, modell.modelId)
  if (treffer.length === 0) return aktion === "loeschen" ? frage : null
  const zeilen = treffer.slice(0, HOECHSTENS).map((v) => `– ${verwendungZeile(v)}`)
  if (treffer.length > HOECHSTENS) zeilen.push(`… und ${treffer.length - HOECHSTENS} weitere`)
  return `${frage}\n\nAchtung: Noch ${treffer.length}× in Libraries eingestellt. Deren Verarbeitungen schicken es weiter an den Dienst und können scheitern:\n${zeilen.join("\n")}`
}
