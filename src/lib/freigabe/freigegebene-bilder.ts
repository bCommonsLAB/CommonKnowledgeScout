/**
 * Einzeln freigegebene Bilder einer internen Datei (E16, Welle F3).
 *
 * Bei `freigabe: intern` geht nichts in die oeffentliche Medienablage — mit
 * einer Ausnahme: Bilder, die ein Mensch einzeln freigibt. Sie stehen flach im
 * Frontmatter des Shadow Twins als Liste von Dateinamen:
 *
 *   freigegebene_bilder: ["img-0.jpeg", "page_003.jpeg"]
 *
 * (im Frontmatter als JSON-Text wie die anderen Listenfelder, gelesen auch als
 * Liste). Verglichen wird ueber den Dateinamen ohne Ordner; der Ordner des
 * Twins (`_Quelle.pdf/`) gehoert nicht dazu. Bei „oeffentlich" ist das Feld
 * ohne Wirkung — dort darf ohnehin alles in die Medienablage.
 *
 * Die Freigabe der Datei und diese Liste gelten je Datei: Nennen mehrere Twins
 * einer Datei Bilder, gilt die Vereinigung (jede Nennung ist eine bewusste
 * Freigabe). Ein unlesbarer Wert ist ein Fehler, nie eine leere Liste.
 * Rein und ohne Server-Abhaengigkeit.
 */

import { FreigabeFehler, darfInMedienablage, type Freigabe } from '@/lib/freigabe/freigabe'

/** Name des Feldes im Frontmatter (flach, snake_case). */
export const FREIGEGEBENE_BILDER_FELD = 'freigegebene_bilder'

/** Freigabe einer Datei samt einzeln freigegebener Bilder — das, was die Medienablage pruefen muss. */
export interface MedienFreigabe {
  freigabe: Freigabe
  /** Dateinamen (ohne Ordner) der einzeln freigegebenen Bilder. */
  freigegebeneBilder: ReadonlySet<string>
}

/** Dateiname ohne Ordner und ohne Abfrage-Teil (`_Quelle.pdf/img-0.jpeg?x` → `img-0.jpeg`). */
export function bildDateiname(nameOderPfad: string): string {
  const ohneAbfrage = nameOderPfad.split(/[?#]/)[0] ?? ''
  const teile = ohneAbfrage.replace(/\\/g, '/').split('/')
  return (teile[teile.length - 1] ?? '').trim()
}

/**
 * Liest das Feld eines Twins. Fehlt es, ist die Liste leer. Erlaubt sind eine
 * Liste von Texten oder deren JSON-Text; alles andere wirft `FreigabeFehler`.
 */
export function leseFreigegebeneBilder(wert: unknown, wo: string): string[] {
  if (wert === undefined || wert === null || wert === '') return []
  let liste: unknown = wert
  if (typeof wert === 'string') {
    try {
      liste = JSON.parse(wert)
    } catch {
      throw new FreigabeFehler(`${FREIGEGEBENE_BILDER_FELD} in ${wo} ist kein JSON-Text einer Liste: ${JSON.stringify(wert)}.`)
    }
  }
  if (!Array.isArray(liste) || liste.some((e) => typeof e !== 'string' || bildDateiname(e) === '')) {
    throw new FreigabeFehler(`${FREIGEGEBENE_BILDER_FELD} in ${wo} muss eine Liste von Dateinamen sein: ${JSON.stringify(wert)}.`)
  }
  return (liste as string[]).map(bildDateiname)
}

/** Vereinigung der Listen aller Twins einer Datei. */
export function freigegebeneBilderAusFrontmattern(
  twins: ReadonlyArray<{ wo: string; frontmatter: Record<string, unknown> }>,
): Set<string> {
  const namen = new Set<string>()
  for (const { wo, frontmatter } of twins) {
    for (const name of leseFreigegebeneBilder(frontmatter[FREIGEGEBENE_BILDER_FELD], wo)) namen.add(name)
  }
  return namen
}

/**
 * Darf dieses Bild in die oeffentliche Medienablage? Bei „oeffentlich" immer,
 * bei „intern" nur, wenn sein Dateiname einzeln freigegeben ist.
 */
export function darfBildInMedienablage(medien: MedienFreigabe, nameOderPfad: string): boolean {
  if (darfInMedienablage(medien.freigabe)) return true
  return medien.freigegebeneBilder.has(bildDateiname(nameOderPfad))
}
