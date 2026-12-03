/**
 * @fileoverview Arbeit in begrenzter Zahl zugleich — fuer Laeufe ueber alle
 * Libraries oder alle Sammlungen der Datenbank.
 *
 * @module admin
 */

/** Fuehrt `arbeit` fuer alle Eintraege aus, hoechstens `grenze` zugleich; Reihenfolge bleibt. */
export async function begrenztParallel<T, R>(eintraege: ReadonlyArray<T>, grenze: number, arbeit: (eintrag: T) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(grenze) || grenze < 1) throw new Error(`begrenztParallel: grenze muss >= 1 sein (hier: ${grenze})`)
  const ergebnisse = new Array<R>(eintraege.length)
  let naechster = 0
  const laeufer = async (): Promise<void> => {
    while (naechster < eintraege.length) {
      const index = naechster
      naechster += 1
      ergebnisse[index] = await arbeit(eintraege[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(grenze, eintraege.length) }, laeufer))
  return ergebnisse
}
