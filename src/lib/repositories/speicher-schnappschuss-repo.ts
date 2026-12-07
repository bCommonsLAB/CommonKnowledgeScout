/**
 * @fileoverview Repository der Speicher-Schnappschuesse (Welle K6).
 *
 * Plattformweit EINE Sammlung (`speicher_schnappschuesse`), abweichend vom
 * Muster „eine Sammlung je Library": Ein Schnappschuss misst alle Libraries in
 * einem Lauf, und verteilt wird ueber alle zugleich.
 *
 * Schreiben, auch wenn zwei Laeufe zugleich schreiben (zwei Klicks, oder ein
 * Klick waehrend des automatischen Laufs):
 * 1. Erst die Zeilen des eigenen Laufs, dann der Kopf.
 * 2. Der Kopf wechselt nur zu einem JUENGEREN Lauf (die Kennung beginnt mit
 *    dem Zeitpunkt). Ein aelterer Lauf verliert und raeumt seine Zeilen weg.
 * 3. Danach wird der Kopf NEU gelesen und nur entfernt, was aelter ist als der
 *    Lauf, der jetzt im Kopf steht — nie die Zeilen des geltenden Laufs und
 *    nie die eines juengeren, der noch unterwegs ist.
 * So gibt es keinen Kopf, dessen Zeilen ein anderer Lauf geloescht hat.
 *
 * Lesen legt keine Indizes an. Ein Kopf ohne seine Zeilen (Altlast, Abbruch)
 * zaehlt beim Lesen nicht als Schnappschuss.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { FileLogger } from '@/lib/debug/logger'
import { getCollection } from '@/lib/mongodb-service'
import {
  kopfId,
  type Schnappschuss, type SchnappschussDokument, type SchnappschussGemeinsam, type SchnappschussKopf, type SchnappschussLibrary, type SchnappschussZeile,
} from '@/lib/speicher/schnappschuss-typen'

export const SCHNAPPSCHUSS_SAMMLUNG = 'speicher_schnappschuesse'

let indexAngelegt = false

function getCol(): Promise<Collection<SchnappschussDokument>> {
  return getCollection<SchnappschussDokument>(SCHNAPPSCHUSS_SAMMLUNG)
}

async function ensureIndexes(col: Collection<SchnappschussDokument>): Promise<void> {
  if (indexAngelegt) return
  await col.createIndex({ monat: 1, art: 1, lauf: 1 }, { name: 'monat_art_lauf' })
  await col.createIndex({ libraryId: 1, monat: 1 }, { name: 'libraryId_monat', sparse: true })
  indexAngelegt = true
}

const istDoppelt = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000

/**
 * Schreibt den Schnappschuss eines Monats. `vorhanden` = ein juengerer Lauf
 * haelt den Kopf; die eigenen Zeilen sind dann wieder entfernt.
 */
export async function schreibeSchnappschuss(kopf: SchnappschussKopf, zeilen: ReadonlyArray<SchnappschussZeile>): Promise<'geschrieben' | 'vorhanden'> {
  if (kopf._id !== kopfId(kopf.monat)) throw new Error(`Schnappschuss-Kopf mit falscher Kennung: "${kopf._id}"`)
  if (zeilen.length === 0) throw new Error('Schnappschuss ohne Zeilen wird nicht geschrieben')
  if (zeilen.some((z) => z.lauf !== kopf.lauf || z.monat !== kopf.monat)) throw new Error('Schnappschuss: Zeilen gehoeren nicht zum Lauf des Kopfes')
  const col = await getCol()
  await ensureIndexes(col)
  const eigene = { monat: kopf.monat, lauf: kopf.lauf, art: { $ne: 'kopf' as const } }
  try {
    await col.insertMany([...zeilen])
    // Trifft der Filter nicht (im Kopf steht derselbe oder ein juengerer Lauf), versucht der Upsert einzufuegen und scheitert am vorhandenen Kopf.
    await col.replaceOne({ _id: kopf._id, lauf: { $lt: kopf.lauf } }, kopf, { upsert: true })
  } catch (error) {
    // Eigene Zeilen wieder entfernen: ohne Kopf waeren sie Reste ohne Bedeutung.
    await col.deleteMany(eigene)
    if (istDoppelt(error)) return 'vorhanden'
    throw error
  }
  // Den Kopf NEU lesen: Inzwischen kann ein juengerer Lauf gewonnen haben. Entfernt wird nur, was aelter ist als der geltende Lauf.
  const aktuell = await col.findOne({ _id: kopf._id })
  if (!aktuell) throw new Error(`Schnappschuss ${kopf.monat}: Kopf nach dem Schreiben nicht gefunden`)
  await col.deleteMany({ monat: kopf.monat, art: { $ne: 'kopf' }, lauf: { $lt: aktuell.lauf } })
  return aktuell.lauf === kopf.lauf ? 'geschrieben' : 'vorhanden'
}

/**
 * Die Koepfe der Monate, die einen GANZEN Schnappschuss haben: Zu jedem Kopf
 * muss die Zeile „gemeinsam und verwaist" seines Laufs da sein (sie wird immer
 * geschrieben). Ein Kopf ohne sie ist kein Schnappschuss und fehlt hier.
 */
export async function leseSchnappschussKoepfe(monate: ReadonlyArray<string>): Promise<SchnappschussKopf[]> {
  if (monate.length === 0) return []
  const col = await getCol()
  const koepfe = (await col.find({ _id: { $in: monate.map(kopfId) } }).toArray()).filter((d): d is SchnappschussKopf => d.art === 'kopf')
  if (koepfe.length === 0) return []
  const mitZeilen = new Set((await col.find({ art: 'gemeinsam', lauf: { $in: koepfe.map((k) => k.lauf) } }, { projection: { lauf: 1 } }).toArray()).map((d) => d.lauf))
  const ohne = koepfe.filter((k) => !mitZeilen.has(k.lauf))
  if (ohne.length > 0) FileLogger.warn('speicher-schnappschuss', 'Kopf ohne Zeilen — zaehlt als „kein Schnappschuss"', { monate: ohne.map((k) => k.monat) })
  return koepfe.filter((k) => mitZeilen.has(k.lauf))
}

/** Der Kopf eines Monats; null = fuer den Monat gibt es keinen (ganzen) Schnappschuss. */
export async function leseSchnappschussKopf(monat: string): Promise<SchnappschussKopf | null> {
  return (await leseSchnappschussKoepfe([monat]))[0] ?? null
}

/** Der ganze Schnappschuss eines Monats; null = keiner — auch dann, wenn nur ein Kopf ohne Zeilen dasteht. */
export async function leseSchnappschuss(monat: string): Promise<Schnappschuss | null> {
  const col = await getCol()
  const kopf = await col.findOne({ _id: kopfId(monat) })
  if (!kopf || kopf.art !== 'kopf') return null
  const zeilen = await col.find({ monat, lauf: kopf.lauf, art: { $ne: 'kopf' } }).toArray()
  const gemeinsam = zeilen.find((z): z is SchnappschussGemeinsam => z.art === 'gemeinsam')
  if (!gemeinsam) {
    FileLogger.warn('speicher-schnappschuss', 'Kopf ohne Zeilen — zaehlt als „kein Schnappschuss"', { monate: [monat] })
    return null
  }
  return { kopf, libraries: zeilen.filter((z): z is SchnappschussLibrary => z.art === 'library').sort((a, b) => b.belegtBytes - a.belegtBytes), gemeinsam }
}

export interface LibraryGroesse {
  libraryId: string
  belegtBytes: number
}

/** Je Lauf die Groessen ALLER Libraries (nur Kennung und belegter Platz) — die Grundlage der Verteilung ueber mehrere Monate. */
export async function leseGroessen(koepfe: ReadonlyArray<SchnappschussKopf>): Promise<Map<string, LibraryGroesse[]>> {
  const jeLauf = new Map<string, LibraryGroesse[]>(koepfe.map((k) => [k.lauf, []]))
  if (koepfe.length === 0) return jeLauf
  const docs = await (await getCol()).find({ art: 'library', lauf: { $in: koepfe.map((k) => k.lauf) } }, { projection: { lauf: 1, art: 1, libraryId: 1, belegtBytes: 1 } }).toArray()
  for (const d of docs) {
    if (d.art === 'library') jeLauf.get(d.lauf)?.push({ libraryId: d.libraryId, belegtBytes: d.belegtBytes })
  }
  return jeLauf
}
