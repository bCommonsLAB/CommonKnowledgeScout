"use client"

/**
 * @fileoverview Ob in einer Library Fragen gehen (Welle H3).
 *
 * Fragt nur die Faehigkeit `fragenStellen` der Library (nie den Datenort).
 * Gibt den Klartext zurueck, wenn Fragen hier gesperrt sind, sonst
 * `undefined`. Chat-Reiter und Story-Modus zeigen ihre Eingabe dann
 * ausgegraut mit diesem Grund, statt sie still wegzulassen.
 */
import { useLibraries } from "@ks/shell/react"

export const FRAGEN_GESPERRT =
  "Fragen stellen geht bei dieser verbundenen Bibliothek von hier aus noch nicht; bitte in der Web-Instanz im Browser."

export function useFragenGesperrt(libraryId: string): string | undefined {
  const library = useLibraries().find((l) => l.id === libraryId)
  return library?.faehigkeiten?.fragenStellen === false ? FRAGEN_GESPERRT : undefined
}
