/**
 * @fileoverview Domaene `bruecken_auftraege` in MongoDB (Welle H6, B1).
 *
 * Zwei globale Sammlungen (Konto-Domaene wie `geraete_schluessel`, nicht je
 * Library): die Auftraege und die Herzschlaege der Geraete. Ein TTL-Index auf
 * `loeschenAm` raeumt erledigte und liegengebliebene Auftraege weg.
 *
 * `abholen` setzt den Zustand mit `findOneAndUpdate` in EINEM Schritt; zwei
 * gleichzeitige Abholer desselben Geraets bekommen nie denselben Auftrag.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { AntwortStand, BrueckenAuftraegeSpeicher, BrueckenAuftrag, GeraeteHerzschlag } from './bruecken-auftraege-speicher'

export const BRUECKEN_AUFTRAEGE_COLLECTION = 'bruecken_auftraege'
export const GERAETE_HERZSCHLAG_COLLECTION = 'geraete_herzschlag'

let indexAuftraege: Promise<unknown> | null = null
let indexHerzschlag: Promise<unknown> | null = null

async function auftraege(): Promise<Collection<BrueckenAuftrag>> {
  const col = await getCollection<BrueckenAuftrag>(BRUECKEN_AUFTRAEGE_COLLECTION)
  if (!indexAuftraege) {
    indexAuftraege = Promise.all([
      col.createIndex({ auftragId: 1 }, { unique: true, name: 'auftragId_unique' }),
      col.createIndex({ geraetKennung: 1, zustand: 1, angelegtAm: 1 }, { name: 'geraet_zustand' }),
      col.createIndex({ loeschenAm: 1 }, { expireAfterSeconds: 0, name: 'loeschenAm_ttl' }),
    ])
  }
  await indexAuftraege
  return col
}

async function herzschlagSammlung(): Promise<Collection<GeraeteHerzschlag>> {
  const col = await getCollection<GeraeteHerzschlag>(GERAETE_HERZSCHLAG_COLLECTION)
  if (!indexHerzschlag) {
    indexHerzschlag = Promise.all([
      col.createIndex({ geraetKennung: 1 }, { unique: true, name: 'geraetKennung_unique' }),
      col.createIndex({ userEmail: 1 }, { name: 'userEmail' }),
    ])
  }
  await indexHerzschlag
  return col
}

function ohneId<T extends object>(doc: T & { _id?: unknown }): T {
  const rest = { ...doc }
  delete rest._id
  return rest
}

export function mongoBrueckenAuftraege(): BrueckenAuftraegeSpeicher {
  return {
    async einstellen(auftrag) {
      await (await auftraege()).insertOne({ ...auftrag })
    },
    async lesen(auftragId) {
      const doc = await (await auftraege()).findOne({ auftragId })
      return doc ? ohneId(doc) : null
    },
    async abholen(geraetKennung, jetzt) {
      const doc = await (await auftraege()).findOneAndUpdate(
        { geraetKennung, zustand: 'wartend', ablaufAm: { $gt: jetzt } },
        { $set: { zustand: 'abgeholt', abgeholtAm: jetzt } },
        { sort: { angelegtAm: 1 }, returnDocument: 'after' },
      )
      return doc ? ohneId(doc) : null
    },
    async antworten(auftragId, geraetKennung, ergebnisText, jetzt): Promise<AntwortStand> {
      const col = await auftraege()
      const r = await col.updateOne(
        { auftragId, geraetKennung, zustand: 'abgeholt', ablaufAm: { $gt: jetzt } },
        { $set: { zustand: 'fertig', ergebnisText, fertigAm: jetzt } },
      )
      if (r.matchedCount === 1) return 'angenommen'
      const doc = await col.findOne({ auftragId })
      if (!doc) return 'unbekannt'
      if (doc.geraetKennung !== geraetKennung) return 'fremd'
      if (doc.zustand === 'abgelaufen' || doc.ablaufAm.getTime() <= jetzt.getTime()) return 'abgelaufen'
      return 'nicht-abgeholt'
    },
    async aufgeben(auftragId, jetzt) {
      await (await auftraege()).updateOne(
        { auftragId, zustand: { $in: ['wartend', 'abgeholt'] } },
        { $set: { zustand: 'abgelaufen', fertigAm: jetzt } },
      )
    },
    async herzschlag(stand) {
      await (await herzschlagSammlung()).updateOne(
        { geraetKennung: stand.geraetKennung },
        { $set: { ...stand } },
        { upsert: true },
      )
    },
    async herzschlaege(userEmail) {
      const docs = await (await herzschlagSammlung()).find({ userEmail }).toArray()
      return docs.map((d) => ohneId(d))
    },
  }
}
