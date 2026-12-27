/**
 * Sammelstelle fuer Mails, die nicht sofort hinausgehen (26.12.2026): Aenderungen
 * an der Website und Einladungen. Das Fenster beginnt mit dem ersten Eintrag und
 * verschiebt sich nicht. Alles liegt in der Datenbank, ein Neustart verliert nichts.
 *
 * EINE globale Sammlung `sammelmeldungen`, weil der Versand alles Faellige auf
 * einmal sucht (Abweichung vom Per-Library-Muster). Ein Versand nimmt eine
 * Meldung in Besitz (`besitz`, Frist in `faelligAb`) und loescht sie erst, wenn
 * alles hinaus ist. Stirbt er vorher, uebernimmt nach der Frist der naechste.
 */

import 'server-only'
import crypto from 'crypto'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import { verlangeMongoDb } from '@/lib/db/umsetzung'

const COLLECTION_NAME = 'sammelmeldungen'
/** So lange gehoert eine Meldung dem Prozess, der sie gerade versendet. */
export const BESITZ_MS = 10 * 60_000

export type SammelArt = 'website' | 'einladung' | 'gast'

export interface Sammelmeldung<E = unknown> {
  _id: string
  art: SammelArt
  libraryId: string
  /** Nur solange das Fenster offen ist: Neue Eintraege haengen sich hier an. */
  offenFuer?: string
  faelligAb: string
  versuche: number
  eintraege: E[]
  /** An diese Adressen ist die Mail schon hinaus; ein neuer Versuch laesst sie aus. */
  erledigt?: string[]
  besitz?: string
  /** Nach zu vielen Versuchen: bleibt zum Nachsehen liegen, wird nicht mehr versendet. */
  aufgegebenAm?: string
}

let indexBereit: Promise<unknown> | null = null

async function sammlung(): Promise<Collection<Sammelmeldung>> {
  // Domaene „nein“ fuer SQL (Plan library-lebenszyklus §11.2): Mails an andere gibt es nur auf dem Server.
  verlangeMongoDb(COLLECTION_NAME)
  const col = await getCollection<Sammelmeldung>(COLLECTION_NAME)
  // Hoechstens ein offenes Fenster je Schluessel, auch bei gleichzeitigen Prozessen.
  indexBereit ??= col.createIndex({ offenFuer: 1 }, { unique: true, sparse: true })
    .catch((error: unknown) => { indexBereit = null; throw error })
  await indexBereit
  return col
}

/** Haengt einen Eintrag an das offene Fenster an oder oeffnet eines; wirft, wenn er nicht gemerkt ist. */
export async function merkeSammelmeldung(args: {
  art: SammelArt
  libraryId: string
  /** Trennt Fenster derselben Library, z. B. je handelnder Person. */
  zusatz?: string
  eintrag: object
  faelligAb: Date
}): Promise<void> {
  const { art, libraryId, zusatz = '', eintrag, faelligAb } = args
  const col = await sammlung()
  const haengeAn = () => col.updateOne(
    { offenFuer: JSON.stringify([art, libraryId, zusatz]) },
    { $push: { eintraege: eintrag }, $setOnInsert: { _id: crypto.randomUUID(), art, libraryId, faelligAb: faelligAb.toISOString(), versuche: 0 } },
    { upsert: true },
  )
  try {
    await haengeAn()
  } catch (error) {
    // Ein anderer Prozess hat das Fenster im selben Moment geoeffnet: Jetzt gibt es eines.
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error
    await haengeAn()
  }
}

/** Nimmt EINE faellige Meldung in Besitz und schliesst ihr Fenster, in einem Schritt. */
export async function nimmFaelligeSammelmeldung(art: SammelArt, jetzt: Date): Promise<Sammelmeldung | null> {
  return (await sammlung()).findOneAndUpdate(
    { art, faelligAb: { $lt: jetzt.toISOString() }, aufgegebenAm: { $exists: false } },
    { $set: { faelligAb: new Date(jetzt.getTime() + BESITZ_MS).toISOString(), besitz: crypto.randomUUID() }, $unset: { offenFuer: '' } },
    { returnDocument: 'after' },
  )
}

/** Legt eine fertige Meldung mit fester Kennung an; gibt es sie schon, geschieht nichts. */
export async function uebernimmSammelmeldung(m: Sammelmeldung): Promise<void> {
  try {
    await (await sammlung()).insertOne(m)
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error
  }
}

const meine = (m: Sammelmeldung) => ({ _id: m._id, besitz: m.besitz })

/** Haelt sofort fest, dass die Mail an diese Adresse hinaus ist. */
export async function vermerkeErledigt(m: Sammelmeldung, email: string): Promise<void> {
  await (await sammlung()).updateOne(meine(m), { $push: { erledigt: email } })
}

export async function schliesseSammelmeldungAb(m: Sammelmeldung): Promise<void> {
  await (await sammlung()).deleteOne(meine(m))
}

/** Gibt eine nicht (ganz) versendete Meldung zurueck: spaeter noch einmal, oder aufgegeben und aufgehoben. */
export async function gibSammelmeldungZurueck(m: Sammelmeldung, stand: { faelligAb: Date; versuche: number; aufgegebenAm?: Date }): Promise<void> {
  await (await sammlung()).updateOne(meine(m), {
    $set: {
      faelligAb: stand.faelligAb.toISOString(), versuche: stand.versuche,
      ...(stand.aufgegebenAm ? { aufgegebenAm: stand.aufgegebenAm.toISOString() } : {}),
    },
  })
}
