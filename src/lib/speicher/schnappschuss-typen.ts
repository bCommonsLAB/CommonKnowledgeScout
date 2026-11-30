/**
 * @fileoverview Speicher-Schnappschuss (Welle K6): was einmal im Monat ueber
 * die Groessen der Sammlungen festgehalten wird. Plattformweit, eine Sammlung.
 *
 * Je Monat stehen drei Arten von Dokumenten: EIN Kopf (wann, wodurch, Summen,
 * nicht gelesene Sammlungen), je Library EINE Zeile und EINE Zeile „gemeinsam
 * und verwaist". Die Zeilen tragen die Kennung des Laufs; gueltig sind nur die
 * Zeilen, deren Lauf im Kopf steht. Ein Kopf ohne seine Zeilen zaehlt nicht
 * als Schnappschuss. Personen und Adressen stehen hier nicht.
 */

import type { SammlungZeile } from './zuordnen'

export const SCHNAPPSCHUSS_AUSLOESER = ['automatisch', 'admin'] as const
export type SchnappschussAusloeser = (typeof SCHNAPPSCHUSS_AUSLOESER)[number]

export interface SchnappschussSummen {
  /** Belegter Platz aller Sammlungen, die einer Library gehoeren (Bytes). */
  libraries: number
  /** Sammlungen ohne Bezug zu einer Library (Auftraege, Fragen-Log, Konten …). */
  gemeinsam: number
  /** Nach einer Library benannt, die es nicht (mehr) gibt, oder mehrfach beansprucht. */
  verwaist: number
  gesamt: number
}

export interface SchnappschussKopf {
  /** `kopf:<JJJJ-MM>` — je Monat genau einer. */
  _id: string
  art: 'kopf'
  monat: string
  lauf: string
  /** Zeitpunkt der Messung (ISO). */
  genommenAm: string
  ausloeser: SchnappschussAusloeser
  summe: SchnappschussSummen
  /** Zahl der Libraries bzw. gelesenen Sammlungen in diesem Lauf. */
  libraries: number
  sammlungen: number
  /** Sammlungen, deren Kennzahlen nicht lesbar waren — sie fehlen in den Summen. */
  fehler: Array<{ name: string; grund: string }>
  /**
   * true = mindestens eine Sammlung war nicht lesbar. Ein solcher Schnappschuss
   * wird NICHT zum Verteilen benutzt: Die fehlende Sammlung waere sonst still
   * „0 Bytes" und ihre Library bekaeme zu wenig oder gar nichts.
   */
  unvollstaendig: boolean
  /** Der wievielte Versuch dieses Monats das ist (der automatische Lauf zaehlt mit und hoert nach einer Obergrenze auf). */
  versuche: number
  /** Vektor-Sammlungen, die mehrere Libraries nennen (unter „verwaist" gefuehrt). */
  mehrfachBeansprucht: Array<{ name: string; libraryIds: string[] }>
}

export interface SchnappschussLibrary {
  /** `<lauf>:lib:<libraryId>` */
  _id: string
  art: 'library'
  monat: string
  lauf: string
  libraryId: string
  /** null = die Library traegt keinen Namen. */
  label: string | null
  dokumente: number
  /** Unkomprimierte Groesse der Dokumente. */
  datenBytes: number
  /** Belegter Platz der Dokumente auf der Platte (komprimiert). */
  speicherBytes: number
  indexBytes: number
  /** `speicherBytes + indexBytes` — danach wird verteilt. */
  belegtBytes: number
  sammlungen: SammlungZeile[]
}

export interface SchnappschussGemeinsam {
  /** `<lauf>:gemeinsam` */
  _id: string
  art: 'gemeinsam'
  monat: string
  lauf: string
  gemeinsamBytes: number
  verwaistBytes: number
  /** `gemeinsamBytes + verwaistBytes` */
  belegtBytes: number
  gemeinsam: SammlungZeile[]
  verwaist: SammlungZeile[]
}

export type SchnappschussDokument = SchnappschussKopf | SchnappschussLibrary | SchnappschussGemeinsam
export type SchnappschussZeile = SchnappschussLibrary | SchnappschussGemeinsam

/** Ein vollstaendiger Schnappschuss eines Monats, wie ihn die Sichten lesen. */
export interface Schnappschuss {
  kopf: SchnappschussKopf
  libraries: SchnappschussLibrary[]
  gemeinsam: SchnappschussGemeinsam
}

/** Unvollstaendig ist ein Schnappschuss, der so markiert ist ODER nicht gelesene Sammlungen nennt. */
export function istUnvollstaendig(kopf: Pick<SchnappschussKopf, 'fehler'> & { unvollstaendig?: boolean }): boolean {
  return kopf.unvollstaendig === true || kopf.fehler.length > 0
}

export const kopfId = (monat: string): string => `kopf:${monat}`
export const libraryZeileId = (lauf: string, libraryId: string): string => `${lauf}:lib:${libraryId}`
export const gemeinsamId = (lauf: string): string => `${lauf}:gemeinsam`
