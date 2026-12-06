/**
 * @fileoverview Kleine reine Hilfen der Kennungs-Messung (Hashes, Endung, Pfad).
 */

import { createHash } from 'node:crypto'
import * as path from 'node:path'

export function kurzHash(daten: string | Uint8Array, laenge = 16): string {
  return createHash('sha256').update(daten).digest('hex').slice(0, laenge)
}

/** Relativer Pfad mit `/` getrennt, ohne leere Teile — gleich auf Windows und Unix. */
export function normalisierePfad(relativ: string): string {
  return relativ.split(/[\\/]+/).filter((teil) => teil.length > 0).join('/')
}

export function pfadHash(relativ: string): string {
  return kurzHash(normalisierePfad(relativ))
}

const ENDUNG_MUSTER = /^\.[a-z0-9]{1,8}$/

/**
 * Dateiendung fuer die Ausgabe. Ungewoehnliche Endungen (lang, mit Leerzeichen)
 * koennten Namensteile enthalten und werden deshalb nur als `(andere)` gezeigt.
 */
export function endungVon(name: string): string {
  const endung = path.extname(name).toLowerCase()
  if (endung === '') return ''
  return ENDUNG_MUSTER.test(endung) ? endung : '(andere)'
}

/** Feste, plattformunabhaengige Reihenfolge, damit zwei Rechner an derselben Stelle abschneiden. */
export function vergleicheNamen(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}
