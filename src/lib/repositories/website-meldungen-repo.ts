/**
 * Gemerkte Aenderungen an oeffentlichen Website-Teilen (Teil B, 25.12.2026) — bis die
 * gesammelte Mail an den Owner rausgeht (`website-meldung.ts`).
 *
 * EINE globale Sammlung `website_meldungen`, ein Dokument je Library und
 * handelnder Person: Mehrere Aenderungen kurz hintereinander haengen sich an.
 * Abweichung vom Per-Library-Muster, weil der Versand alle faelligen auf einmal sucht.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import { verlangeMongoDb } from '@/lib/db/umsetzung'

const COLLECTION_NAME = 'website_meldungen'

export interface WebsiteMeldungEintrag {
  /** Klartext fuer die Mail, z. B. `Seite „Start“ geändert`. */
  was: string
  am: string
}

export interface WebsiteMeldung {
  _id: string
  libraryId: string
  akteur: string
  faelligAb: string
  versuche: number
  eintraege: WebsiteMeldungEintrag[]
}

async function sammlung() {
  // Domaene „nein“ fuer SQL (Plan library-lebenszyklus §11.2): Mails an andere gibt es nur auf dem Server.
  verlangeMongoDb(COLLECTION_NAME)
  return getCollection<WebsiteMeldung>(COLLECTION_NAME)
}

/** Haengt Eintraege an die offene Meldung an; die Frist der ersten Aenderung bleibt stehen. */
export async function merkeWebsiteMeldung(
  wer: { libraryId: string; akteur: string }, eintraege: WebsiteMeldungEintrag[], faelligAb: Date, versuche = 0,
): Promise<void> {
  await (await sammlung()).updateOne(
    { _id: `${wer.libraryId}|${wer.akteur}` },
    { $push: { eintraege: { $each: eintraege } }, $setOnInsert: { ...wer, faelligAb: faelligAb.toISOString(), versuche } },
    { upsert: true },
  )
}

/** Nimmt EINE faellige Meldung heraus (in einem Schritt, damit zwei Prozesse sie nicht doppelt senden). */
export async function nimmFaelligeWebsiteMeldung(jetzt: Date): Promise<WebsiteMeldung | null> {
  return (await sammlung()).findOneAndDelete({ faelligAb: { $lt: jetzt.toISOString() } })
}
