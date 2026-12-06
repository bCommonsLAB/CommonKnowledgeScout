/**
 * @fileoverview Format der Embedding-Datei `emb-<anbieter>-<modell>.bin` (ADR 0015, E10, E19).
 *
 * @description
 * Veroeffentlichte Beschreibung: `docs/contracts/embedding-datei-format.md`.
 * Aufbau: Kennung (8 Bytes) · Kopflaenge (uint32, little-endian) · Kopf (JSON,
 * UTF-8, mit Leerzeichen aufgefuellt) · Vektoren (Zahlentyp aus dem Kopf).
 *
 * Reine Funktionen, kein Speicherzugriff. Lesen weist ab, statt zu raten
 * (`no-silent-fallbacks.md`).
 *
 * @module library/embeddings
 */

import { createHash } from 'crypto'
import { ZAHLENTYPEN, bytesJeZahl, leseVektoren, schreibeVektoren, type Zahlentyp } from './zahlen'

export const EMBEDDING_DATEI_FORMAT = 'knowledgescout.embeddings'
export const EMBEDDING_DATEI_VERSION = 1
/** Die ersten 8 Bytes jeder Embedding-Datei (ASCII). */
export const EMBEDDING_DATEI_KENNUNG = 'KSEMBED\n'
const KOPF_START = 12

export const ABSCHNITT_ARTEN = ['abschnitt', 'kapitel', 'dokument'] as const
export type AbschnittArt = (typeof ABSCHNITT_ARTEN)[number]
export const TWIN_ARTEN = ['transcript', 'transformation'] as const
export type TwinArt = (typeof TWIN_ARTEN)[number]

export interface EmbeddingAbschnitt {
  /** Eindeutig in der Datei. Abschnitte: laufende Nummer als Text; Dokument-Vektor: `dokument`. */
  id: string
  art: AbschnittArt
  /** Eingebetteter Text; Pflicht bei `abschnitt` und `kapitel`. */
  text?: string
  /** Zeichenpositionen im eingebetteten Text (nicht in der Twin-Datei). */
  start?: number
  ende?: number
  seite?: number
  ueberschrift?: string
  /** Weitere Angaben des Abschnitts (z. B. Herkunft aus einem Anhang); Leser geben sie unveraendert weiter. */
  felder?: Record<string, unknown>
}

export interface EmbeddingTwin {
  art: TwinArt
  /** Vorlage der Transformation; fehlt beim Transkript. */
  vorlage?: string
  /** Zielsprache der Transformation; fehlt beim Transkript. */
  sprache?: string
  /** `sha256:<hex>` ueber den Text des Twins ohne Frontmatter, siehe {@link twinFingerabdruck}. */
  fingerabdruck: string
}

export interface EmbeddingKopf {
  format: typeof EMBEDDING_DATEI_FORMAT
  formatVersion: number
  geschriebenAm: string
  anbieter: string
  modell: string
  dimension: number
  zahlentyp: Zahlentyp
  twin: EmbeddingTwin
  abschnitte: EmbeddingAbschnitt[]
}

export interface EmbeddingDatei {
  kopf: EmbeddingKopf
  /** Ein Vektor je Eintrag in `kopf.abschnitte`, in derselben Reihenfolge. */
  vektoren: number[][]
}

export class EmbeddingDateiFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmbeddingDateiFehler'
  }
}

/** Fingerabdruck eines Twins: SHA-256 ueber den Text ohne Frontmatter-Block, Zeilenenden als LF, ohne Rand-Leerraum. */
export function twinFingerabdruck(markdown: string): string {
  const ohneKopf = markdown.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
  const text = ohneKopf.replace(/\r\n/g, '\n').trim()
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`
}

function pruefeKopf(kopf: EmbeddingKopf, anzahlVektoren: number): void {
  const fehler: (text: string) => never = (text) => { throw new EmbeddingDateiFehler(text) }
  if (!Number.isInteger(kopf.dimension) || kopf.dimension < 1) fehler(`dimension ist keine ganze Zahl ≥ 1: ${String(kopf.dimension)}`)
  if (!ZAHLENTYPEN.includes(kopf.zahlentyp)) fehler(`Unbekannter zahlentyp: "${String(kopf.zahlentyp)}"`)
  for (const feld of ['anbieter', 'modell', 'geschriebenAm'] as const) {
    if (typeof kopf[feld] !== 'string' || kopf[feld].trim() === '') fehler(`${feld} fehlt`)
  }
  const twin = kopf.twin
  if (!twin || typeof twin !== 'object') fehler('twin fehlt')
  if (!TWIN_ARTEN.includes(twin.art)) fehler(`Unbekannte twin.art: "${String(twin.art)}"`)
  if (typeof twin.fingerabdruck !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(twin.fingerabdruck)) fehler('twin.fingerabdruck ist kein sha256:<hex>')
  if (twin.art === 'transformation' && (!twin.vorlage || !twin.sprache)) fehler('twin.vorlage und twin.sprache sind bei einer Transformation Pflicht')
  if (!Array.isArray(kopf.abschnitte)) fehler('abschnitte fehlt')
  if (kopf.abschnitte.length !== anzahlVektoren) fehler(`${kopf.abschnitte.length} Abschnitte, aber ${anzahlVektoren} Vektoren`)
  const gesehen = new Set<string>()
  for (const abschnitt of kopf.abschnitte) {
    if (!abschnitt || typeof abschnitt.id !== 'string' || abschnitt.id === '') fehler('Abschnitt ohne id')
    if (gesehen.has(abschnitt.id)) fehler(`Abschnitt-id doppelt: "${abschnitt.id}"`)
    gesehen.add(abschnitt.id)
    if (!ABSCHNITT_ARTEN.includes(abschnitt.art)) fehler(`Abschnitt "${abschnitt.id}": unbekannte art "${String(abschnitt.art)}"`)
    if (abschnitt.art !== 'dokument' && typeof abschnitt.text !== 'string') fehler(`Abschnitt "${abschnitt.id}": text fehlt`)
  }
}

/** Kopf und Vektoren → Bytes. Wirft bei einem Kopf, der dem Contract nicht entspricht. */
export function serialisiereEmbeddingDatei(datei: EmbeddingDatei): Uint8Array {
  pruefeKopf(datei.kopf, datei.vektoren.length)
  const vektoren = schreibeVektoren(datei.vektoren, datei.kopf.dimension, datei.kopf.zahlentyp)
  let kopf = new TextEncoder().encode(`${JSON.stringify(datei.kopf)}\n`)
  // Auffuellen, damit die Vektoren an einer durch 8 teilbaren Stelle beginnen.
  const rest = (KOPF_START + kopf.length) % 8
  if (rest !== 0) kopf = new TextEncoder().encode(`${JSON.stringify(datei.kopf)}${' '.repeat(8 - rest)}\n`)
  const aus = new Uint8Array(KOPF_START + kopf.length + vektoren.length)
  aus.set(new TextEncoder().encode(EMBEDDING_DATEI_KENNUNG), 0)
  new DataView(aus.buffer).setUint32(8, kopf.length, true)
  aus.set(kopf, KOPF_START)
  aus.set(vektoren, KOPF_START + kopf.length)
  return aus
}

/** Liest nur den Kopf (ohne die Vektoren umzurechnen) und prueft die Dateilaenge. */
export function leseEmbeddingKopf(bytes: Uint8Array): { kopf: EmbeddingKopf; vektorenAb: number } {
  const fehler: (text: string) => never = (text) => { throw new EmbeddingDateiFehler(text) }
  if (bytes.length < KOPF_START) fehler('Datei ist kuerzer als Kennung und Kopflaenge')
  if (new TextDecoder().decode(bytes.subarray(0, 8)) !== EMBEDDING_DATEI_KENNUNG) fehler('Kennung fehlt — keine Embedding-Datei')
  const laenge = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true)
  if (KOPF_START + laenge > bytes.length) fehler('Kopflaenge reicht ueber das Dateiende')
  let roh: unknown
  try {
    roh = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(KOPF_START, KOPF_START + laenge)))
  } catch (error) {
    fehler(`Kopf ist kein gueltiges JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const kopf = roh as EmbeddingKopf
  if (!kopf || typeof kopf !== 'object' || kopf.format !== EMBEDDING_DATEI_FORMAT) fehler(`format ist nicht "${EMBEDDING_DATEI_FORMAT}"`)
  if (!Number.isInteger(kopf.formatVersion) || kopf.formatVersion < 1) fehler('formatVersion ist keine ganze Zahl ≥ 1')
  if (kopf.formatVersion > EMBEDDING_DATEI_VERSION) {
    fehler(`formatVersion ${kopf.formatVersion} ist neuer als diese Anwendung (${EMBEDDING_DATEI_VERSION}) — Anwendung aktualisieren`)
  }
  const anzahl = Array.isArray(kopf.abschnitte) ? kopf.abschnitte.length : 0
  pruefeKopf(kopf, anzahl)
  const vektorenAb = KOPF_START + laenge
  const erwartet = vektorenAb + anzahl * kopf.dimension * bytesJeZahl(kopf.zahlentyp)
  if (bytes.length !== erwartet) fehler(`Dateilaenge ${bytes.length} passt nicht zum Kopf (erwartet ${erwartet})`)
  return { kopf, vektorenAb }
}

export function leseEmbeddingDatei(bytes: Uint8Array): EmbeddingDatei {
  const { kopf, vektorenAb } = leseEmbeddingKopf(bytes)
  return { kopf, vektoren: leseVektoren(bytes, vektorenAb, kopf.abschnitte.length, kopf.dimension, kopf.zahlentyp) }
}

/** Gleicher Inhalt? `geschriebenAm` zaehlt nicht mit; verglichen wird Byte fuer Byte nach dem Schreiben. */
export function embeddingDateiGleich(vorhanden: Uint8Array, neu: EmbeddingDatei): boolean {
  const alt = leseEmbeddingKopf(vorhanden).kopf
  const soll = serialisiereEmbeddingDatei({ ...neu, kopf: { ...neu.kopf, geschriebenAm: alt.geschriebenAm } })
  return soll.length === vorhanden.length && soll.every((byte, i) => byte === vorhanden[i])
}
