/**
 * @fileoverview Messdatei einlesen und streng pruefen (keine stillen Annahmen).
 */

import { MESS_FORMAT, type MessDatei } from './typen'

function istObjekt(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function pruefeEintrag(x: unknown, nr: number): void {
  if (!istObjekt(x)) throw new Error(`Eintrag ${nr}: kein Objekt`)
  const b = x.bestandteile
  const ok =
    typeof x.pfadHash === 'string' && typeof x.endung === 'string' && typeof x.kennung === 'string' &&
    (x.art === 'datei' || x.art === 'ordner') && istObjekt(b) &&
    typeof b.nameHash === 'string' && typeof b.groesse === 'number' && typeof b.mtimeMs === 'number' &&
    typeof b.ctimeMs === 'number' && typeof b.birthtimeMs === 'number' && typeof b.inode === 'string' &&
    (b.kopfHash4k === null || typeof b.kopfHash4k === 'string')
  if (!ok) throw new Error(`Eintrag ${nr}: Felder fehlen oder haben den falschen Typ`)
}

function pruefeFehler(x: unknown, nr: number): void {
  if (!istObjekt(x) || typeof x.pfadHash !== 'string' || typeof x.endung !== 'string' || typeof x.grund !== 'string') {
    throw new Error(`Fehler-Eintrag ${nr}: Felder fehlen oder haben den falschen Typ`)
  }
}

/** Liest den Text einer Messdatei; wirft mit Quelle in der Meldung bei jedem Formatproblem. */
export function liesMessDatei(text: string, quelle: string): MessDatei {
  let roh: unknown
  try {
    roh = JSON.parse(text)
  } catch (e) {
    throw new Error(`${quelle}: kein gueltiges JSON (${e instanceof Error ? e.message : String(e)})`)
  }
  if (!istObjekt(roh)) throw new Error(`${quelle}: kein Objekt`)
  if (roh.format !== MESS_FORMAT) throw new Error(`${quelle}: unbekanntes Format "${String(roh.format)}", erwartet "${MESS_FORMAT}"`)
  if (!Array.isArray(roh.eintraege) || !Array.isArray(roh.fehler)) throw new Error(`${quelle}: eintraege oder fehler fehlt`)
  if (typeof roh.abgeschnitten !== 'boolean' || typeof roh.label !== 'string') throw new Error(`${quelle}: Kopfdaten unvollstaendig`)
  try {
    roh.eintraege.forEach(pruefeEintrag)
    roh.fehler.forEach(pruefeFehler)
  } catch (e) {
    throw new Error(`${quelle}: ${e instanceof Error ? e.message : String(e)}`)
  }
  const hashes = (roh.eintraege as Array<{ pfadHash: string }>).map((e) => e.pfadHash)
  if (new Set(hashes).size !== hashes.length) throw new Error(`${quelle}: Pfad-Hash kommt doppelt vor`)
  return roh as unknown as MessDatei
}
