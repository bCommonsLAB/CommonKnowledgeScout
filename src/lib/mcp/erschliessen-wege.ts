/**
 * @fileoverview Audio-Optionen der Bruecke und der Schritt nach der Transkription.
 *
 * @description
 * Die Transkription kennt einen Weg: Standard-Transkription mit Kontext und
 * Begriffen. Die Sprecher-Erkennung beim Anbieter (Secretary-Route
 * `audio/process-diarized`) gibt es nicht mehr (30.11.2026); Sprecher ordnet
 * der Assistent im Reiter „Korrektur" der KS-Oberflaeche zu. Die Antwort der
 * Werkzeuge nennt je Audio-Quelle diesen naechsten Schritt, damit das
 * Transkript vor der Transformation geprueft wird.
 *
 * @module mcp
 */

import { readAudioContextOptions } from '@/lib/external-jobs/audio-context'

export interface AudioEingabe {
  kontext?: string
  begriffe?: string[]
}

/** Was nach der Transkription einer Audio-Quelle kommt (Antwortfeld `transkription`). */
export interface AudioTranskriptionHinweis {
  naechsterSchritt: string
}

export const AUDIO_NAECHSTER_SCHRITT =
  'Standard-Transkription mit Kontext und Begriffen. Danach das Transkript im Reiter „Korrektur" ' +
  'der KS-Oberflaeche pruefen (Hoerfehler, Namen) und dort die Sprecher zuordnen — erst dann transformieren.'

export const AUDIO_TRANSKRIPTION_HINWEIS: AudioTranskriptionHinweis = { naechsterSchritt: AUDIO_NAECHSTER_SCHRITT }

/** Bruecken-Eingabe → typgepruefte Job-Optionen (dieselbe Pruefung wie die Pipeline-Route). */
export function audioOptionenAusEingabe(eingabe: AudioEingabe): Record<string, unknown> {
  const gelesen = readAudioContextOptions({
    audioPrompt: eingabe.kontext,
    audioKeywords: eingabe.begriffe,
  })
  if ('error' in gelesen) throw new Error(gelesen.error)
  return gelesen.options
}
