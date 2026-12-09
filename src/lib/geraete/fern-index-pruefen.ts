/**
 * @fileoverview Was die Web-Instanz prueft, bevor Vektoren eines Geraets in ihren Index gehen (Welle H4b-4).
 *
 * Owner-Entscheid E17 (a), 09.12.2026: Das Geraet rechnet die Einbettungen
 * einer Buero-Library und schickt Abschnitte und Meta-Dokument ueber die
 * Leitung. Die Web-Instanz traut den Angaben nicht und prueft selbst:
 *
 * 1. Modell und Dimension muessen zu IHRER Library passen. Sonst laegen Fragen
 *    und Abschnitte in verschiedenen Vektorraeumen; das waere still falsch.
 * 2. Freigabe (E16) wie beim Ingest an der Web-Instanz: Die Datei haelt die
 *    Mindest-Freigabe der Library ein. Eine interne Datei traegt in den
 *    Feldern `url`, `attachments_url`, `coverThumbnailUrl` keine Adresse
 *    (`NIE_BEI_INTERN`, F3/F4).
 * 3. Abschnitte und Kapitel kommen als Entwurf (`publicationStatus: draft`)
 *    an, egal was das Geraet schickt; den Spiegel des Meta-Dokuments setzt
 *    erst `index.statusSpiegeln` aus dem GESPEICHERTEN Meta-Dokument. Bricht
 *    der Ingest dazwischen ab, sehen Gaeste die Abschnitte nicht.
 *
 * Ohne Datenbank: Die Fern-Aufrufe in `fern-schreiben-index.ts` lesen die
 * Library und rufen diese Regeln.
 */
import 'server-only'
import { freigabeDerDatei, FreigabeFehler, haeltMindestEin, mindestFreigabeDerLibrary, type Freigabe } from '@/lib/freigabe/freigabe'
import { NIE_BEI_INTERN } from '@/lib/freigabe/interne-veroeffentlichung'
import type { PublicationStatus } from '@/lib/repositories/chunk-publication-status'
import { FernArgumentFehler } from './fern-argumente'

/** Fehler in den Angaben des Geraets; die Fern-Route antwortet 400 mit dem Text. */
export class IndexAngabeFehler extends FernArgumentFehler {}

export interface EinbettungDerLibrary {
  modell: string
  dimension: number
}

export function pruefeEinbettungDerLibrary(geschickt: EinbettungDerLibrary, library: EinbettungDerLibrary): void {
  if (geschickt.modell !== library.modell) {
    throw new IndexAngabeFehler(`Einbettungsmodell „${geschickt.modell}“ passt nicht zur Library („${library.modell}“).`)
  }
  if (geschickt.dimension !== library.dimension) {
    throw new IndexAngabeFehler(`Dimension ${geschickt.dimension} passt nicht zur Library (${library.dimension}).`)
  }
}

/** Abschnitte und Kapitel vom Geraet: immer erst Entwurf (siehe Kopf, Punkt 3). */
export const STATUS_VOM_GERAET: PublicationStatus = 'draft'

const ADRESSE = /^https?:\/\//i

function hatAdresse(wert: unknown): boolean {
  if (typeof wert === 'string') return ADRESSE.test(wert.trim())
  if (Array.isArray(wert)) return wert.some(hatAdresse)
  return false
}

/**
 * Prueft die Lesersicht (`docMetaJson`) eines Meta-Dokuments vom Geraet und
 * gibt die geltende Freigabe zurueck. Wirft `IndexAngabeFehler`.
 */
export function pruefeFreigabeImIndex(docMetaJson: unknown, libraryConfig: { mindestFreigabe?: unknown } | undefined | null): Freigabe {
  if (docMetaJson === null || typeof docMetaJson !== 'object' || Array.isArray(docMetaJson)) {
    throw new IndexAngabeFehler('Meta-Dokument ohne Lesersicht (docMetaJson).')
  }
  const lesersicht = docMetaJson as Record<string, unknown>
  let freigabe: Freigabe
  let mindest: Freigabe
  try {
    freigabe = freigabeDerDatei(lesersicht.freigabe, 'docMetaJson.freigabe').freigabe
    mindest = mindestFreigabeDerLibrary(libraryConfig)
  } catch (error) {
    if (error instanceof FreigabeFehler) throw new IndexAngabeFehler(error.message)
    throw error
  }
  if (!haeltMindestEin(freigabe, mindest)) {
    throw new IndexAngabeFehler(`Die Library verlangt mindestens die Freigabe „${mindest}“; das Dokument trägt „${freigabe}“.`)
  }
  if (freigabe === 'intern') {
    const mitAdresse = NIE_BEI_INTERN.filter((feld) => hatAdresse(lesersicht[feld]))
    if (mitAdresse.length > 0) {
      throw new IndexAngabeFehler(`Interne Datei mit Adresse der Medienablage in ${mitAdresse.join(', ')}; das geht nicht in den Index.`)
    }
  }
  return freigabe
}
