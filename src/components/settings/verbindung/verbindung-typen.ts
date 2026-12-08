/**
 * @fileoverview Antworten der lokalen Routen `/api/verbindung*` fuer die
 * Oberflaeche (Welle O4). Nur Typ-Importe aus den Server-Modulen: Sie fallen
 * beim Uebersetzen weg, der Browser laedt keinen Verbindungs-Code.
 */
export type { VerbindungsStand } from "@/lib/verbindung/verbinden"
export type { VerbundeneLibrariesAntwort, VerbundeneLibrary } from "@/lib/verbindung/verbundene-libraries"
export type { SecretaryStand } from "@/lib/verbindung/secretary-zugang"
export type { SecretaryHandStand } from "@/lib/verbindung/secretary-hand"

/** Fehlertext einer Antwort ohne Erfolg. */
export async function fehlerText(antwort: Response): Promise<string> {
  const daten = (await antwort.json().catch(() => ({}))) as { error?: string; meldung?: string }
  return daten.error ?? daten.meldung ?? `Fehler ${antwort.status}`
}
