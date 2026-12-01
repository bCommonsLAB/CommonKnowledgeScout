/**
 * @fileoverview Admin-Sicht „Kosten": Energie des Erstellens als Zeile neben
 * dem Betrag (Owner-Entscheid 01.12.2026). Reine Funktion ohne React.
 *
 * Die Energie ist eine obere Grenze (`energie.ts`), kein Messwert. Gemessenes
 * und Hochgerechnetes stehen zusammengezogen mit „≈" da; fehlt fuer einen Teil
 * die Angabe, heisst es „mindestens" — nie eine 0 fuer Unbekanntes.
 */

import { energieGesamt, type EnergieAngabe } from './energie'
import { energieKurz } from './format'

/** „Energie: ≈ 31 kWh (obere Grenze)"; null, wenn es nichts zu nennen gibt (nichts erfasst oder nur Wege ohne Modell). */
export function energieZeile(a: EnergieAngabe, unvollstaendig = false): string | null {
  const e = energieGesamt(a, unvollstaendig)
  if (e.wh === 0) return e.mindestens ? 'Energie: ohne Angabe' : null
  const wert = energieKurz(e.wh, 'de-DE')
  return e.mindestens ? `Energie: mindestens ${wert} (für einen Teil fehlt die Angabe)` : `Energie: ${wert} (obere Grenze)`
}
