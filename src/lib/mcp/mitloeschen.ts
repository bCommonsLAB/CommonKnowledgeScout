/**
 * @fileoverview Weitere Spuren einer Quelle in `loeschen` und
 * `verwaisten_twin_loeschen`: gemeinsamer Parameter und gemeinsame Antwortfelder.
 *
 * @module mcp
 */
import { z } from 'zod'
import { BLEIBT_IMMER, SPUR_ARTEN } from '@/lib/quelle-loeschen/spuren-arten'
import type { WeitereNachher } from '@/lib/quelle-loeschen/weitere-spuren'

export const MITLOESCHEN = z.array(z.enum(SPUR_ARTEN)).optional().describe(
  'Weitere Spuren, die mit weg sollen; ohne Angabe bleiben sie stehen und stehen unter geblieben. Nur setzen, was der ' +
  'Mensch nach der Vorschau ausdruecklich will. antworten: ganze Eintraege, sie fehlen dann auch im Verlauf der ' +
  'Fragenden (Verbrauchszahlen bleiben). folgeantworten: spaetere Antworten im selben Chat, sie koennen den Inhalt ohne ' +
  'Quellenangabe weitertragen und sind nach dem Loeschen der antworten nicht mehr zuordenbar. chattitel: nur der Titel. ' +
  'durchlaeufe: Aufzeichnungen des Erfassungs-Assistenten. protokoll: nur Ergebnis- und Fehlertexte.',
)

/** Was die Bruecke nicht erreicht; steht in jeder Antwort, damit niemand „alles weg“ behauptet. */
const AUSSERHALB = 'Nicht geprueft: Papierkorb und fruehere Versionen im Speicher, Zwischenspeicher des Secretary-Dienstes, Sicherungen (instanzdaten_exportieren) und Kopien in anderen Libraries.'

export const RAND = { bleibtImmer: BLEIBT_IMMER, ausserhalb: AUSSERHALB }

export const weitereFelder = (e: WeitereNachher) => ({ mitgeloescht: e.mitgeloescht, geblieben: e.geblieben, nichtPruefbar: e.nichtPruefbar, ...RAND })
