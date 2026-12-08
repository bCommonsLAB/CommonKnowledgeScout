/**
 * Pruefungen der Freigabe auf dem Server (E16, Welle F1): beim Start eines
 * Auftrags, beim Lesen der Auftrags-Parameter und beim Speichern der
 * Mindest-Freigabe einer Library. Die Grundregeln stehen in `freigabe.ts`.
 * Rein, ohne Server-Abhaengigkeit (testbar ohne Datenbank).
 */

import {
  FREIGABE_LABEL,
  FreigabeFehler,
  INTERN_NOCH_NICHT_GEBAUT_TEXT,
  haeltMindestEin,
  istWaehlbar,
  leseFreigabe,
  type Freigabe,
  type FreigabeDerDatei,
} from '@/lib/freigabe/freigabe'

/**
 * Pruefung auf dem Server, bevor ein Auftrag die Freigabe einer Datei setzt.
 * - Hat die Datei schon einen Twin (`bestehend`), bleibt dessen Wert: Die
 *   Freigabe wird mit dem ersten Twin gespeichert; gewechselt wird sie nur
 *   ueber den eigenen Weg aus Welle F4 (`freigabe-wechsel*.ts`).
 *   Fragt der Auftrag einen anderen Wert an → Fehler.
 * - Sonst: `angefragt` fehlt → es gilt die Mindest-Freigabe der Library (ohne
 *   Einschraenkung die Vorgabe). Das ist die dokumentierte Regel fuer
 *   Auftraege ohne Dialog (Stapel, Bruecke).
 * - `angefragt` ist lockerer als die Mindest-Freigabe → Fehler.
 * - Ein nicht waehlbarer Wert (`INTERN_GEBAUT`, seit F3 an) → Fehler.
 * Gibt den Wert zurueck, der mit dem Auftrag gespeichert wird.
 */
export function freigabeFuerAuftrag(args: {
  angefragt: unknown
  mindest: Freigabe
  bestehend?: FreigabeDerDatei | null
}): Freigabe {
  if (args.bestehend) {
    const bleibt = args.bestehend.freigabe
    if (args.angefragt !== undefined && leseFreigabe(args.angefragt, 'Auftrag (freigabe)') !== bleibt) {
      throw new FreigabeFehler(
        `Die Datei hat schon einen Twin mit Freigabe „${FREIGABE_LABEL[bleibt]}“. Ein Auftrag wechselt sie nicht; wechseln geht im Dialog „Aufbereiten & Publizieren“ (Freigabe wechseln) oder mit freigabe_wechseln.`,
      )
    }
    return bleibt
  }
  const freigabe = args.angefragt === undefined ? args.mindest : leseFreigabe(args.angefragt, 'Auftrag (freigabe)')
  if (!haeltMindestEin(freigabe, args.mindest)) {
    throw new FreigabeFehler(
      `Freigabe „${FREIGABE_LABEL[freigabe]}“ ist lockerer als die Mindest-Freigabe der Library („${FREIGABE_LABEL[args.mindest]}“).`,
    )
  }
  if (!istWaehlbar(freigabe)) throw new FreigabeFehler(INTERN_NOCH_NICHT_GEBAUT_TEXT)
  return freigabe
}

/**
 * Freigabe aus den Parametern eines Auftrags (`parameters.freigabe`), wie die
 * Start-Route sie gespeichert hat. Fehlt sie, kam der Auftrag ueber einen Weg
 * ohne Dialog (`undefined`, der Schreibstempel laesst das Feld dann stehen).
 * Ein unbekannter Wert ist ein Fehler.
 */
export function freigabeAusAuftrag(parameters: Record<string, unknown> | undefined | null): Freigabe | undefined {
  const wert = parameters?.freigabe
  if (wert === undefined) return undefined
  return leseFreigabe(wert, 'Auftrag (parameters.freigabe)')
}

/**
 * Pruefung auf dem Server, bevor die Mindest-Freigabe einer Library gespeichert
 * wird (PATCH/PUT der Library). Bleibt der Wert gleich, ist nichts zu pruefen;
 * ein neuer Wert muss bekannt und waehlbar sein („intern" seit F3).
 * Wird die Mindest-Freigabe erhoeht, aendert KnowledgeScout keine Datei still;
 * die Einstellungen listen lockerere Dateien auf (`dateienLockererAls`).
 */
export function pruefeMindestFreigabeAenderung(alt: unknown, neu: unknown): void {
  if (neu === alt) return
  const freigabe = leseFreigabe(neu, 'config.mindestFreigabe')
  if (!istWaehlbar(freigabe)) throw new FreigabeFehler(INTERN_NOCH_NICHT_GEBAUT_TEXT)
}
