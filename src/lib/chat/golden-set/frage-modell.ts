/**
 * @fileoverview Welches Sprachmodell eine Frage ueber Bruecke und Laeufer beantwortet (05.12.2026).
 *
 * @description
 * `frage_stellen`, `golden_set_fahren` und `scripts/golden-set-run.ts` nahmen
 * bisher das Standard-Modell der App, auch wenn die Library ein eigenes
 * Chat-Modell fuehrt (`chat.models.chat`) — die Messung lief dann mit einem
 * anderen Modell als die Library selbst (Befund der Probe Stufe 2). Reihenfolge:
 *  1. `aufruf`  — ausdruecklich genannt (nur Laeufer und Job-Optionen)
 *  2. `library` — `chat.models.chat` der Library
 *  3. `standard` — erstes aktives Modell der KS-Liste
 * Die Herkunft steht in der Antwort. Kein stilles Ausweichen: Ist das Modell
 * der Library in der Liste abgeschaltet, scheitert die Frage mit den waehlbaren
 * Modellen. Ein Modell, das nicht in der Liste steht, wird wie verlangt
 * gerechnet (so haelt es auch `waehleChatModell` der Chat-Routen).
 *
 * @module chat/golden-set
 */

import { getAllLlmModels } from '@/lib/db/llm-models-repo'
import { findeModell } from '@/lib/db/llm-models-admin-repo'

export const MODELL_HERKUNFT = ['aufruf', 'library', 'standard'] as const
export type ModellHerkunft = (typeof MODELL_HERKUNFT)[number]

export interface FrageModell {
  model: string
  modellHerkunft: ModellHerkunft
}

/** Lesbarer Zusatz fuer Log-Zeilen, z. B. „Modell x (Chat-Modell der Library)". */
export const MODELL_HERKUNFT_TEXT: Record<ModellHerkunft, string> = {
  aufruf: 'im Aufruf genannt',
  library: 'Chat-Modell der Library',
  standard: 'Standard-Modell der App, die Library nennt keines',
}

export async function waehleFrageModell(wahl: { aufruf?: string; library?: string }): Promise<FrageModell> {
  const aufruf = wahl.aufruf?.trim()
  if (aufruf) return { model: aufruf, modellHerkunft: 'aufruf' }

  const library = wahl.library?.trim()
  if (library) {
    const eintrag = await findeModell(library)
    if (eintrag && !eintrag.isActive) {
      const aktive = (await getAllLlmModels()).map((m) => m.modelId)
      throw new Error(
        `Chat-Modell der Library "${library}" ist in der KS-Liste abgeschaltet — waehlbar: ` +
          `${aktive.length > 0 ? aktive.join(', ') : '(keine aktiven Modelle)'}. ` +
          'Setzen mit konfiguration_setzen modelle.chat; "" entfernt das Feld, dann gilt das Standard-Modell der App',
      )
    }
    return { model: library, modellHerkunft: 'library' }
  }

  // getAllLlmModels wirft bei einem Datenbankfehler — anders als getDefaultLlmModel, das ihn als „kein Modell" meldet.
  const standard = (await getAllLlmModels())[0]?.modelId
  if (!standard) throw new Error('Kein Modell: Die Library nennt kein Chat-Modell (chat.models.chat) und die App hat kein aktives Modell')
  return { model: standard, modellHerkunft: 'standard' }
}
