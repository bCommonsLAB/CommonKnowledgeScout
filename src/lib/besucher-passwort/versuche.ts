/**
 * Bremse gegen das Durchprobieren von Besucher-Passwoertern.
 *
 * Gezaehlt werden FEHLVERSUCHE je Absender und Library, dazu ein Deckel je
 * Library, weil sich die Absender-Adresse faelschen laesst. Der Zaehler liegt
 * im Prozessspeicher (wie `realtime-rate-limit.ts`): Bei mehreren Instanzen
 * gilt er je Instanz.
 */

const FENSTER_MS = 10 * 60 * 1000
export const MAX_JE_ABSENDER = 8
export const MAX_JE_LIBRARY = 200

const fehlversuche = new Map<string, number[]>()

function aktuelle(key: string, jetzt: number): number[] {
  const liste = (fehlversuche.get(key) ?? []).filter((t) => t > jetzt - FENSTER_MS)
  if (liste.length > 0) fehlversuche.set(key, liste)
  else fehlversuche.delete(key)
  return liste
}

function schluessel(libraryId: string, absender: string): Array<[string, number]> {
  return [[`${libraryId}|${absender}`, MAX_JE_ABSENDER], [`${libraryId}|`, MAX_JE_LIBRARY]]
}

/** Sekunden bis zum naechsten erlaubten Versuch; 0 = jetzt erlaubt. */
export function wartezeit(libraryId: string, absender: string, jetzt: number = Date.now()): number {
  let sekunden = 0
  for (const [key, max] of schluessel(libraryId, absender)) {
    const liste = aktuelle(key, jetzt)
    if (liste.length >= max) sekunden = Math.max(sekunden, Math.ceil((liste[liste.length - max] + FENSTER_MS - jetzt) / 1000))
  }
  return sekunden
}

export function merkeFehlversuch(libraryId: string, absender: string, jetzt: number = Date.now()): void {
  for (const [key] of schluessel(libraryId, absender)) fehlversuche.set(key, [...aktuelle(key, jetzt), jetzt])
  if (fehlversuche.size > 5000) for (const key of [...fehlversuche.keys()]) aktuelle(key, jetzt)
}

/** Nur fuer Tests. */
export function versucheZuruecksetzen(): void {
  fehlversuche.clear()
}
