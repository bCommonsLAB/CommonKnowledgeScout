/**
 * @fileoverview Repository der Speicher-Schnappschuesse (Welle K6).
 *
 * Plattformweit EINE Sammlung (`speicher_schnappschuesse`), abweichend vom
 * Muster „eine Sammlung je Library": Ein Schnappschuss misst alle Libraries in
 * einem Lauf, und verteilt wird ueber alle zugleich.
 *
 * Schreiben ist idempotent je Monat: erst die Zeilen des Laufs, dann der Kopf.
 * Gewinnt ein anderer Lauf den Kopf, raeumt der Verlierer seine Zeilen weg.
 * Lesen legt keine Indizes an.
 */

import type { Collection } from 'mongodb'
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
 * Schreibt den Schnappschuss eines Monats. Ohne `ersetzen` bleibt ein
 * vorhandener Schnappschuss stehen (`vorhanden`) — so nimmt der automatische
 * Lauf je Monat genau einen, auch wenn zwei Prozesse zugleich laufen.
 */
export async function schreibeSchnappschuss(
  kopf: SchnappschussKopf,
  zeilen: ReadonlyArray<SchnappschussZeile>,
  o: { ersetzen: boolean },
): Promise<'geschrieben' | 'vorhanden'> {
  if (kopf._id !== kopfId(kopf.monat)) throw new Error(`Schnappschuss-Kopf mit falscher Kennung: "${kopf._id}"`)
  if (zeilen.some((z) => z.lauf !== kopf.lauf || z.monat !== kopf.monat)) throw new Error('Schnappschuss: Zeilen gehoeren nicht zum Lauf des Kopfes')
  const col = await getCol()
  await ensureIndexes(col)
  const eigene = { monat: kopf.monat, lauf: kopf.lauf, art: { $ne: 'kopf' as const } }
  try {
    if (zeilen.length > 0) await col.insertMany([...zeilen])
    if (o.ersetzen) await col.replaceOne({ _id: kopf._id }, kopf, { upsert: true })
    else await col.insertOne(kopf)
  } catch (error) {
    // Eigene Zeilen wieder entfernen: ohne Kopf waeren sie Reste ohne Bedeutung.
    await col.deleteMany(eigene)
    if (!o.ersetzen && istDoppelt(error)) return 'vorhanden'
    throw error
  }
  // Zeilen frueherer Laeufe dieses Monats sind jetzt ungueltig.
  await col.deleteMany({ monat: kopf.monat, art: { $ne: 'kopf' }, lauf: { $ne: kopf.lauf } })
  return 'geschrieben'
}

/** Der Kopf eines Monats; null = fuer den Monat gibt es keinen Schnappschuss. */
export async function leseSchnappschussKopf(monat: string): Promise<SchnappschussKopf | null> {
  const doc = await (await getCol()).findOne({ _id: kopfId(monat) })
  return doc && doc.art === 'kopf' ? doc : null
}

/** Die Koepfe mehrerer Monate (fuer den Jahresvergleich). */
export async function leseSchnappschussKoepfe(monate: ReadonlyArray<string>): Promise<SchnappschussKopf[]> {
  if (monate.length === 0) return []
  const docs = await (await getCol()).find({ _id: { $in: monate.map(kopfId) } }).toArray()
  return docs.filter((d): d is SchnappschussKopf => d.art === 'kopf')
}

/** Der ganze Schnappschuss eines Monats; null = keiner. */
export async function leseSchnappschuss(monat: string): Promise<Schnappschuss | null> {
  const kopf = await leseSchnappschussKopf(monat)
  if (!kopf) return null
  const zeilen = await (await getCol()).find({ monat, lauf: kopf.lauf, art: { $ne: 'kopf' } }).toArray()
  return {
    kopf,
    libraries: zeilen.filter((z): z is SchnappschussLibrary => z.art === 'library').sort((a, b) => b.belegtBytes - a.belegtBytes),
    gemeinsam: zeilen.find((z): z is SchnappschussGemeinsam => z.art === 'gemeinsam') ?? null,
  }
}

/** Die Zeilen EINER Library zu den gegebenen Koepfen (nur gueltige Laeufe). */
export async function leseLibraryZeilen(libraryId: string, koepfe: ReadonlyArray<SchnappschussKopf>): Promise<SchnappschussLibrary[]> {
  if (koepfe.length === 0) return []
  const docs = await (await getCol()).find({ libraryId, art: 'library', lauf: { $in: koepfe.map((k) => k.lauf) } }).toArray()
  return docs.filter((d): d is SchnappschussLibrary => d.art === 'library')
}
