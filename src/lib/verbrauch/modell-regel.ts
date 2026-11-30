/**
 * @fileoverview EINE Regel fuer „das Modell eines Aufrufs" (K5-Nachtrag).
 *
 * Zwei Stellen brauchen dieselbe Antwort: der Stempel `llm_model` an der
 * Transformation (`template-response-model.ts`) und der Preis je Modell
 * (`einheitspreise.ts`, `umfangspreise.ts`). Gaelten verschiedene Regeln,
 * truege ein Artefakt ein Modell, fuer das die Stichprobe denselben Lauf nicht
 * zaehlt — Stempel und Preis faenden nie zueinander.
 *
 * Regel: Es zaehlen Zeilen, die nicht gescheitert sind und in Tokens rechnen
 * (Seiten und Sekunden sind kein Sprachmodell einer Transformation). Gibt es
 * darunter Zeilen mit dem Zweck `template_transform`, entscheiden nur diese;
 * sonst alle. Nennen sie genau ein Modell, ist es das Modell des Aufrufs —
 * sonst `null`: kein geratener Wert.
 */

export interface ModellZeile {
  modell: string
  zweck: string
  /** `tokens`, `seiten` oder `sekunden`; unbekannte Angaben zaehlen nicht als Tokens. */
  einheit: string
  gescheitert: boolean
}

export const ZWECK_TRANSFORMATION = 'template_transform'

/** Das eine Modell der Zeilen nach der gemeinsamen Regel; `null`, wenn keines oder mehrere genannt sind. */
export function modellDerZeilen(zeilen: ReadonlyArray<ModellZeile>): string | null {
  const brauchbar = zeilen.filter((z) => !z.gescheitert && z.einheit === 'tokens')
  const transformation = brauchbar.filter((z) => z.zweck === ZWECK_TRANSFORMATION)
  const modelle = new Set((transformation.length > 0 ? transformation : brauchbar).map((z) => z.modell.trim()).filter((m) => m !== ''))
  return modelle.size === 1 ? [...modelle][0] : null
}
