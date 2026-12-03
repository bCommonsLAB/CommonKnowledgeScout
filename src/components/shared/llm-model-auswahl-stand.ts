/**
 * @fileoverview Stand des Modell-Auswahlfelds: unbekannter Wert oder Ladefehler (02.12.2026).
 *
 * @description
 * Ein gespeichertes Modell, das nicht (mehr) in der geladenen Liste steht, darf
 * nicht als leeres Feld erscheinen — sonst haelt man es fuer „kein Default",
 * waehrend die Verarbeitung es weiter an den Dienst schickt. Konnte die Liste
 * nicht geladen werden, ist das KEIN unbekanntes Modell: dann zaehlt nur der
 * Ladefehler. Reine Funktion, damit sie ohne Oberflaeche pruefbar ist.
 */

export type ModellAuswahlHinweis =
  | { art: 'keiner' }
  | { art: 'ladefehler'; meldung: string }
  | { art: 'unbekannt'; modelId: string }

export interface ModellAuswahlEingabe {
  value: string | undefined
  modelIds: readonly string[]
  isLoading: boolean
  /** Meldung, wenn die Liste nicht geladen werden konnte; sonst null. */
  ladeFehler: string | null
}

export function bewerteModellAuswahl({ value, modelIds, isLoading, ladeFehler }: ModellAuswahlEingabe): ModellAuswahlHinweis {
  if (isLoading) return { art: 'keiner' }
  if (ladeFehler !== null) return { art: 'ladefehler', meldung: ladeFehler }
  const gewaehlt = value?.trim() ?? ''
  if (gewaehlt === '' || modelIds.includes(gewaehlt)) return { art: 'keiner' }
  return { art: 'unbekannt', modelId: gewaehlt }
}

/** Beschriftung des markierten Eintrags fuer den unbekannten Wert. */
export function unbekannterEintragText(modelId: string): string {
  return `${modelId} — nicht mehr in der Modellliste`
}

export const UNBEKANNT_WARNUNG =
  'Das gespeicherte Modell ist unbekannt: Es steht nicht mehr in der Modellliste. ' +
  'Verarbeitungen schicken es trotzdem an den Dienst und können scheitern. ' +
  'Bitte ein Modell wählen oder „(kein Default)".'

export function ladeFehlerText(meldung: string): string {
  return `Modellliste nicht geladen: ${meldung}. Ob das gespeicherte Modell noch gilt, ist nicht geprüft.`
}
