/**
 * @fileoverview Ausweich-Modell fuer Fragen (Owner 01.12.2026).
 *
 * @description
 * Ein Sprachmodell kann beim Anbieter verschwinden, waehrend es bei uns noch in
 * der Liste steht oder im Browser einer Besucherin gemerkt ist. Die Frage soll
 * dann trotzdem beantwortet werden — mit der Vorgabe der Liste (erstes aktives
 * Modell). Das ist KEIN stiller Fallback: jeder Ersatz wird geloggt, geht als
 * `ersetztFuer` am Schritt `llm_start` an die Oberflaeche und steht im Fragen-Log.
 *
 * Zwei Stellen:
 *  - `waehleChatModell` VOR der Frage (und vor dem Cache-Hash): ein in der Liste
 *    abgeschaltetes Modell wird durch die Vorgabe ersetzt. Modelle, die nicht in
 *    der Liste stehen, bleiben unberuehrt.
 *  - `ersatzNachAusfall` NACH einem gescheiterten Aufruf: Nur wenn eine Probe
 *    des Modells scheitert UND die Gegenprobe der Vorgabe klappt, gilt das Modell
 *    als ausgefallen. Dann wird es abgeschaltet (Probe gespeichert, sichtbar auf
 *    „Mein Konto > Sprachmodelle") und die Vorgabe genannt. Scheitert auch die
 *    Gegenprobe, liegt es am Dienst oder am Schluessel — nichts wird abgeschaltet.
 *
 * @module llm-models
 */

import { LlmProviderError } from '@/lib/chat/common/llm'
import { getAllLlmModels } from '@/lib/db/llm-models-repo'
import { aendereModell, findeModell, speichereProbe } from '@/lib/db/llm-models-admin-repo'
import { probiereModell } from './modell-probe'

/** Steht als `updatedBy` am Eintrag, wenn das System ein Modell abschaltet. */
export const AUSFALL_URHEBER = 'system:modell-ausfall'

export interface ChatModellWahl {
  /** Das Modell, mit dem gerechnet wird. */
  modell: string
  /** Gesetzt, wenn `modell` ein anderes ersetzt: das gewuenschte, abgeschaltete Modell. */
  ersetztFuer?: string
}

/** Vorgabe der Liste ohne `ausser`: erstes aktives Modell nach Reihenfolge. */
async function vorgabeOhne(ausser: string): Promise<string | null> {
  const andere = (await getAllLlmModels()).find((m) => m.modelId !== ausser)
  return andere ? andere.modelId : null
}

/** Vor der Frage: ein abgeschaltetes Modell der Liste durch die Vorgabe ersetzen. */
export async function waehleChatModell(gewuenscht: string): Promise<ChatModellWahl> {
  const eintrag = await findeModell(gewuenscht)
  // Nicht in der Liste (z. B. Modell aus einer Library-Konfig) oder aktiv: so rechnen wie verlangt.
  if (!eintrag || eintrag.isActive) return { modell: gewuenscht }
  const vorgabe = await vorgabeOhne(gewuenscht)
  if (!vorgabe) throw new Error(`Sprachmodell "${gewuenscht}" ist abgeschaltet und kein anderes Modell ist aktiv`)
  console.warn(`[chat-ausweich] "${gewuenscht}" ist abgeschaltet — die Frage laeuft mit der Vorgabe "${vorgabe}"`)
  return { modell: vorgabe, ersetztFuer: gewuenscht }
}

/** Nur Ablehnungen der Anfrage (4xx) koennen am Modell liegen; Zeitueberschreitung und 5xx nicht. */
function istAblehnung(fehler: unknown): boolean {
  if (!(fehler instanceof LlmProviderError) || fehler.code !== 'SecretaryRequestError') return false
  const status = fehler.statusCode
  return status !== undefined && status >= 400 && status < 500
}

/**
 * Nach einem gescheiterten Aufruf: Ist `modell` ausgefallen? Dann abschalten und
 * das Ersatz-Modell liefern; sonst `null` (der urspruengliche Fehler gilt).
 */
export async function ersatzNachAusfall(modell: string, fehler: unknown): Promise<string | null> {
  if (!istAblehnung(fehler)) return null
  const eintrag = await findeModell(modell)
  if (!eintrag) return null
  const ersatz = await vorgabeOhne(modell)
  if (!ersatz) return null
  // Inzwischen abgeschaltet (eine gleichzeitige Frage hat den Ausfall schon festgestellt): ohne neue Probe ausweichen.
  if (!eintrag.isActive) {
    console.warn(`[chat-ausweich] "${modell}" wurde waehrend der Frage abgeschaltet — sie laeuft mit "${ersatz}" neu`)
    return ersatz
  }
  const probe = await probiereModell(modell)
  // Das Modell antwortet: der Fehler hat eine andere Ursache (z. B. zu langer Prompt).
  if (probe.ok) return null
  const gegenprobe = await probiereModell(ersatz)
  if (!gegenprobe.ok) {
    console.error(`[chat-ausweich] "${modell}" und die Vorgabe "${ersatz}" scheitern beide — Dienst oder Schluessel, nichts abgeschaltet`)
    return null
  }
  await speichereProbe(modell, probe, AUSFALL_URHEBER)
  await aendereModell(modell, { isActive: false }, AUSFALL_URHEBER)
  console.error(`[chat-ausweich] "${modell}" ist ausgefallen (${probe.fehler ?? 'ohne Angabe'}) — abgeschaltet, Fragen laufen mit "${ersatz}"`)
  return ersatz
}
