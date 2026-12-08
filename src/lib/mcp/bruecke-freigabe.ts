/**
 * @fileoverview Freigabe einer Quelle an der Bruecke (E16, Welle F2).
 *
 * @description
 * `quelle_erschliessen` und `transformation_starten` nehmen einen optionalen
 * Parameter `freigabe`. Der Server entscheidet je Quelle mit derselben Regel
 * wie der Dialog (`freigabeDerQuelle`): Hat die Datei schon einen Twin, gilt
 * dessen Wert (ein anderer Wunsch wird abgewiesen, der Wechsel ist Welle F4);
 * sonst der Wunsch, ohne Wunsch die Mindest-Freigabe der Library. „intern“
 * ist seit Welle F3 waehlbar (`INTERN_GEBAUT`). Der Wert geht als
 * `parameters.freigabe` in den Auftrag und steht je Quelle in der Antwort.
 *
 * @module mcp
 */

import { z } from 'zod'
import { FREIGABE_WERTE, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeDerQuelle } from '@/lib/freigabe/freigabe-start'
import type { Library } from '@/types/library'

export const FREIGABE_INPUT = z.enum(FREIGABE_WERTE).optional().describe(
  'E16: Darf die Datei den Kreis der Library verlassen? oeffentlich | intern. WEGLASSEN ist der Normalfall: ' +
  'Hat die Datei schon einen Twin, gilt dessen Wert (ein anderer wird abgewiesen; wechseln mit freigabe_wechseln); ' +
  'sonst die Mindest-Freigabe der Library. intern: nichts in die Medienablage ausser einzeln freigegebenen Bildern ' +
  '(Feld freigegebene_bilder), kein Cover, Publizieren nur mit Text, Metadaten und Vektoren. jobs[].freigabe nennt den Wert.')

/** Freigabe fuer den Auftrag einer Quelle; wirft `FreigabeFehler` mit Klartext. */
export function freigabeFuerBrueckenquelle(library: Library, sourceId: string, angefragt: Freigabe | undefined): Promise<Freigabe> {
  return freigabeDerQuelle({ libraryId: library.id, libraryConfig: library.config, sourceId, angefragt })
}
