/**
 * @fileoverview Argumente eines Fern-Aufrufs pruefen (Welle H2).
 *
 * Was ein Geraet schickt, ist fremde Eingabe. Jede Lese-Funktion nimmt nur,
 * was sie braucht, mit Typ; alles andere ist ein Fehler (400), kein
 * Standardwert. Zwei Regeln gelten fuer alles:
 *
 * - Kein Schluessel beginnt mit `$` und keiner heisst `__proto__`,
 *   `constructor`, `prototype`: Die Beschreibung eines Filters darf nie zu
 *   einem MongoDB-Operator werden.
 * - Ein Feldname in einer Filter-Bedingung (`feld`) ist ein Pfad aus
 *   Buchstaben, Ziffern, `_`, `-` und Punkten.
 *
 * Personen-Angaben (E-Mail, Sitzung) nimmt keine Lese-Funktion vom Geraet:
 * Die Person ist die des Schluessels.
 */
import 'server-only'

/** Ablehnung wegen falscher Argumente; die Fern-Route antwortet 400. */
export class FernArgumentFehler extends Error {}

const VERBOTENE_SCHLUESSEL = new Set(['__proto__', 'constructor', 'prototype'])
export const FELD_MUSTER = /^[A-Za-z_][A-Za-z0-9_.-]*$/
const MAX_TIEFE = 20

function pruefeTief(wert: unknown, pfad: string, tiefe: number): void {
  if (tiefe > MAX_TIEFE) throw new FernArgumentFehler(`Argumente zu tief verschachtelt (${pfad})`)
  if (Array.isArray(wert)) {
    wert.forEach((e, i) => pruefeTief(e, `${pfad}[${i}]`, tiefe + 1))
    return
  }
  if (wert === null || typeof wert !== 'object') return
  for (const [k, w] of Object.entries(wert as Record<string, unknown>)) {
    if (k.startsWith('$') || VERBOTENE_SCHLUESSEL.has(k)) {
      throw new FernArgumentFehler(`Unzulässiger Schlüssel „${k}“ in ${pfad}`)
    }
    if (k === 'feld' && (typeof w !== 'string' || !FELD_MUSTER.test(w))) {
      throw new FernArgumentFehler(`Unzulässiger Feldname in ${pfad}: ${JSON.stringify(w)}`)
    }
    pruefeTief(w, `${pfad}.${k}`, tiefe + 1)
  }
}

/** Die Argumente als Objekt, geprueft nach den Regeln oben. */
export function argumenteObjekt(roh: unknown): Record<string, unknown> {
  if (roh === null || typeof roh !== 'object' || Array.isArray(roh)) {
    throw new FernArgumentFehler('Argumente fehlen oder sind kein Objekt.')
  }
  pruefeTief(roh, 'argumente', 0)
  return roh as Record<string, unknown>
}

export function text(a: Record<string, unknown>, name: string): string {
  const w = a[name]
  if (typeof w !== 'string' || w.trim() === '') throw new FernArgumentFehler(`Argument „${name}“ fehlt oder ist kein Text.`)
  return w
}

export function textOderLeer(a: Record<string, unknown>, name: string): string | undefined {
  const w = a[name]
  if (w === undefined || w === null) return undefined
  if (typeof w !== 'string') throw new FernArgumentFehler(`Argument „${name}“ ist kein Text.`)
  return w
}

export function ganzzahl(a: Record<string, unknown>, name: string, min: number, max: number): number {
  const w = a[name]
  if (typeof w !== 'number' || !Number.isInteger(w) || w < min || w > max) {
    throw new FernArgumentFehler(`Argument „${name}“ muss eine ganze Zahl von ${min} bis ${max} sein.`)
  }
  return w
}

export function textListe(a: Record<string, unknown>, name: string, max = 1000): string[] {
  const w = a[name]
  if (!Array.isArray(w) || w.length > max || !w.every((e) => typeof e === 'string')) {
    throw new FernArgumentFehler(`Argument „${name}“ muss eine Liste von höchstens ${max} Texten sein.`)
  }
  return w as string[]
}

export function liste(a: Record<string, unknown>, name: string): unknown[] {
  const w = a[name]
  if (!Array.isArray(w)) throw new FernArgumentFehler(`Argument „${name}“ muss eine Liste sein.`)
  return w
}

export function objekt(a: Record<string, unknown>, name: string): Record<string, unknown> {
  const w = a[name]
  if (w === null || typeof w !== 'object' || Array.isArray(w)) throw new FernArgumentFehler(`Argument „${name}“ muss ein Objekt sein.`)
  return w as Record<string, unknown>
}

/** Projektion: je Feld 0 oder 1, sonst nichts. */
export function projektion(a: Record<string, unknown>, name: string): Record<string, number> {
  const p = objekt(a, name)
  for (const [feld, w] of Object.entries(p)) {
    if ((w !== 0 && w !== 1) || !FELD_MUSTER.test(feld)) throw new FernArgumentFehler(`Projektion „${feld}“ ist unzulässig.`)
  }
  return p as Record<string, number>
}

/** Datum (kommt als `{ "@datum": … }` und ist nach `fernDurchgehen` ein `Date`). */
export function datum(a: Record<string, unknown>, name: string): Date {
  const w = a[name]
  if (!(w instanceof Date) || Number.isNaN(w.getTime())) throw new FernArgumentFehler(`Argument „${name}“ muss ein Datum sein.`)
  return w
}

/** Zeitpunkt als ISO-Text (Twins, Verbrauch schreiben ihn so). */
export function isoZeit(a: Record<string, unknown>, name: string): string {
  const w = text(a, name)
  if (Number.isNaN(Date.parse(w))) throw new FernArgumentFehler(`Argument „${name}“ ist kein Zeitpunkt.`)
  return w
}
