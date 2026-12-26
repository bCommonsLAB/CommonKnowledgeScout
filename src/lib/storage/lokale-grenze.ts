/**
 * @fileoverview Grenze des Library-Ordners im Dateisystem, auch ueber Verknuepfungen.
 *
 * @description
 * Die Pfadpruefung (`library-grenze.ts`) sieht nur den Text eines Pfads. Eine
 * Verknuepfung im Ordner kann trotzdem auf etwas ausserhalb zeigen. Deshalb
 * wird hier der wirkliche Ort verglichen. Der Library-Ordner selbst darf eine
 * Verknuepfung sein; Verknuepfungen innerhalb des Ordners bleiben erlaubt.
 *
 * Gemeinsam genutzt vom `FileSystemProvider` und der Route
 * `/api/storage/filesystem`.
 *
 * @module storage
 */

import 'server-only'
import { lstat, realpath as realpathCallback } from 'fs'
import * as path from 'path'
import { promisify } from 'util'
import { ausserhalbDerLibrary, pfadAusKennung, pruefeEintragsname } from './library-grenze'
import { StorageError } from './types'

// Die JavaScript-Fassung statt `fs.promises.realpath`: Letztere scheitert unter
// Windows auf manchen eingebundenen Laufwerken.
const realpath = promisify(realpathCallback)
const lstatAsync = promisify(lstat)

export const LOKALER_PROVIDER = 'filesystem'

function istNichtDa(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** Liegt `pfad` in `ordner` (oder ist er es)? Vergleicht nur Text, beide absolut. */
export function liegtDarin(ordner: string, pfad: string): boolean {
  const relativ = path.relative(ordner, pfad)
  return relativ !== '..' && !relativ.startsWith(`..${path.sep}`) && !path.isAbsolute(relativ)
}

/** Ein leerer Pfad waere der Ordner des Serverprozesses, nie eine Library. */
export function pruefeBasisordner(basis: string | undefined): string {
  if (typeof basis !== 'string' || basis.trim() === '') {
    throw new StorageError('Fuer diese Library ist kein Ordner eingetragen.', 'INVALID_PATH', LOKALER_PROVIDER)
  }
  return basis
}

/** Wirklicher Ort von `pfad`; fehlt er, der des naechsten vorhandenen Elternordners. */
async function wirklicherOrt(pfad: string): Promise<string> {
  for (let aktuell = pfad; ; aktuell = path.dirname(aktuell)) {
    try {
      return await realpath(aktuell)
    } catch (error) {
      if (!istNichtDa(error)) throw error
    }
    // Verknuepfung ins Leere: Schreiben legte das Ziel dort an, wohin sie zeigt.
    const eintrag = await lstatAsync(aktuell).catch((error: unknown) => {
      if (istNichtDa(error)) return null
      throw error
    })
    if (eintrag?.isSymbolicLink()) throw ausserhalbDerLibrary(LOKALER_PROVIDER)
    if (path.dirname(aktuell) === aktuell) return aktuell
  }
}

/** Wirft, wenn `absolut` — ueber Text oder Verknuepfung — ausserhalb von `basis` liegt. */
export async function pruefeLokalenOrt(basis: string, absolut: string): Promise<string> {
  const ordner = pruefeBasisordner(basis)
  if (!liegtDarin(ordner, absolut)) throw ausserhalbDerLibrary(LOKALER_PROVIDER)
  if (path.relative(ordner, absolut) === '') return absolut
  const [wurzel, ort] = await Promise.all([wirklicherOrt(ordner), wirklicherOrt(absolut)])
  if (!liegtDarin(wurzel, ort)) throw ausserhalbDerLibrary(LOKALER_PROVIDER)
  return absolut
}

/** Absoluter, geprufter Pfad zu einer Kennung. Ob dort etwas liegt, sagt er nicht. */
export async function lokalerPfadAusKennung(basis: string, kennung: string): Promise<string> {
  const ordner = pruefeBasisordner(basis)
  const relativ = pfadAusKennung(kennung, LOKALER_PROVIDER)
  if (relativ === '') return ordner
  return pruefeLokalenOrt(ordner, path.join(ordner, ...relativ.split('/')))
}

/** Absoluter, geprufter Pfad fuer einen Eintrag `name` in einem schon geprueften Ordner. */
export async function lokalesZiel(basis: string, ordnerAbsolut: string, name: unknown): Promise<string> {
  return pruefeLokalenOrt(basis, path.join(ordnerAbsolut, pruefeEintragsname(name, LOKALER_PROVIDER)))
}
