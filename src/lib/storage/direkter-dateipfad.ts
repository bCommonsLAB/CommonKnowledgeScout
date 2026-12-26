/**
 * Pfad einer Datei auf der Platte dieses Rechners, um grosse Dateien ohne
 * Umweg ueber den Arbeitsspeicher hochzuladen. Nur lokale Libraries haben
 * einen: Bei allen anderen ist der eingetragene Pfad ein Ordner im
 * Cloud-Speicher und sagt nichts ueber diesen Rechner.
 *
 * `null` = kein direkter Pfad, der Aufrufer liest ueber den Provider. Eine
 * Kennung, die aus dem Library-Ordner fuehrt, wirft (storage-contracts §11).
 */

import 'server-only'
import { stat } from 'node:fs/promises'
import type { Library } from '@/types/library'
import { lokalerPfadAusKennung } from './lokale-grenze'

export async function direkterDateipfad(library: Pick<Library, 'type' | 'path'>, fileId: string): Promise<string | null> {
  if (library.type !== 'local') return null
  const pfad = await lokalerPfadAusKennung(library.path, fileId)
  return (await stat(pfad)).isFile() ? pfad : null
}
