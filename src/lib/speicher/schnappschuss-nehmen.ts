/**
 * @fileoverview Speicher-Schnappschuss nehmen (Welle K6): die Groessen aller
 * Sammlungen JETZT messen, den Libraries zuordnen und fuer den laufenden Monat
 * festhalten.
 *
 * Gemessen wird immer der Zustand von heute; einen vergangenen Monat kann man
 * nicht nachmessen. Ein Monat ohne Schnappschuss bleibt deshalb „kein
 * Schnappschuss" — er bekommt keinen Wert aus einem anderen Monat.
 */

import { randomUUID } from 'node:crypto'
import { listeLibraryKennungen } from '@/lib/admin/alle-libraries'
import { schreibeSchnappschuss } from '@/lib/repositories/speicher-schnappschuss-repo'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { leseSammlungen, type SammlungFehler } from './sammlungen-lesen'
import {
  gemeinsamId, kopfId, libraryZeileId,
  type SchnappschussAusloeser, type SchnappschussGemeinsam, type SchnappschussKopf, type SchnappschussLibrary, type SchnappschussZeile,
} from './schnappschuss-typen'
import { speicherZuordnen, type SpeicherUebersicht } from './zuordnen'

export interface SchnappschussLauf {
  monat: string
  lauf: string
  genommenAm: string
  ausloeser: SchnappschussAusloeser
  /** Der wievielte Versuch dieses Monats (ab 1). */
  versuche: number
}

/** Zuordnung + Fehler der Messung → Kopf und Zeilen eines Laufs. Rein, ohne Datenbank. */
export function schnappschussDokumente(
  u: SpeicherUebersicht,
  fehler: ReadonlyArray<SammlungFehler>,
  l: SchnappschussLauf,
): { kopf: SchnappschussKopf; zeilen: SchnappschussZeile[] } {
  const libraries = u.libraries.map((x): SchnappschussLibrary => ({
    _id: libraryZeileId(l.lauf, x.library.id), art: 'library', monat: l.monat, lauf: l.lauf,
    libraryId: x.library.id, label: x.library.label,
    dokumente: x.dokumente, datenBytes: x.datenBytes, speicherBytes: x.speicherBytes, indexBytes: x.indexBytes, belegtBytes: x.belegtBytes,
    sammlungen: x.sammlungen,
  }))
  const gemeinsam: SchnappschussGemeinsam = {
    _id: gemeinsamId(l.lauf), art: 'gemeinsam', monat: l.monat, lauf: l.lauf,
    gemeinsamBytes: u.summe.gemeinsam, verwaistBytes: u.summe.verwaist, belegtBytes: u.summe.gemeinsam + u.summe.verwaist,
    gemeinsam: u.gemeinsam, verwaist: u.verwaist,
  }
  const sammlungen = u.libraries.reduce((n, x) => n + x.sammlungen.length, 0) + u.gemeinsam.length + u.verwaist.length
  const kopf: SchnappschussKopf = {
    _id: kopfId(l.monat), art: 'kopf', monat: l.monat, lauf: l.lauf, genommenAm: l.genommenAm, ausloeser: l.ausloeser,
    summe: u.summe, libraries: libraries.length, sammlungen,
    fehler: [...fehler], unvollstaendig: fehler.length > 0, versuche: l.versuche, mehrfachBeansprucht: u.mehrfachBeansprucht,
  }
  return { kopf, zeilen: [...libraries, gemeinsam] }
}

export interface SchnappschussErgebnis {
  /** `vorhanden` = ein juengerer Lauf haelt den Schnappschuss des Monats; dieser Lauf hat nichts hinterlassen. */
  status: 'geschrieben' | 'vorhanden'
  kopf: SchnappschussKopf
}

/**
 * Misst und speichert den laufenden Monat; ein vorhandener Schnappschuss wird
 * ersetzt. Ob ueberhaupt gemessen werden soll, entscheidet der Aufrufer (der
 * automatische Lauf prueft vorher, der Admin-Knopf misst immer). Konnten
 * Sammlungen nicht gelesen werden, ist der Schnappschuss `unvollstaendig` und
 * wird nicht zum Verteilen benutzt.
 */
export async function nimmSchnappschuss(o: { ausloeser: SchnappschussAusloeser; jetzt?: Date; versuche?: number }): Promise<SchnappschussErgebnis> {
  const jetzt = o.jetzt ?? new Date()
  const lauf = `${jetzt.toISOString()}-${randomUUID().slice(0, 8)}`
  const [{ sammlungen, fehler }, libraries] = await Promise.all([leseSammlungen(), listeLibraryKennungen()])
  const uebersicht = speicherZuordnen(sammlungen, libraries.map((x) => ({ id: x.libraryId, label: x.label, vektorSammlung: x.vektorSammlung })))
  const { kopf, zeilen } = schnappschussDokumente(uebersicht, fehler, { monat: aktuellerMonat(jetzt), lauf, genommenAm: jetzt.toISOString(), ausloeser: o.ausloeser, versuche: o.versuche ?? 1 })
  return { status: await schreibeSchnappschuss(kopf, zeilen), kopf }
}
