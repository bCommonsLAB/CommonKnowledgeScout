/**
 * @fileoverview Domaene `geraete_schluessel` in MongoDB (Welle O4, H1).
 *
 * Eine globale Sammlung (Konto-Domaene wie `mcp_account_keys`, nicht je
 * Library). Felder ohne Wert stehen als `null` im Dokument, damit Anfrage und
 * aktives Geraet sich ueber `schluesselHash: null` unterscheiden lassen.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { GeraeteAnfrage, GeraeteSchluesselSpeicher } from './geraete-schluessel-speicher'

export const GERAETE_SCHLUESSEL_COLLECTION = 'geraete_schluessel'

interface GeraetDoc {
  kennung: string
  userEmail: string
  geraetName: string
  schluesselHash: string | null
  codeHash: string | null
  challenge: string | null
  codeGueltigBis: Date | null
  angelegtAm: Date
  zuletztBenutzt: Date | null
}

let indexBereit: Promise<unknown> | null = null

async function sammlung(): Promise<Collection<GeraetDoc>> {
  const col = await getCollection<GeraetDoc>(GERAETE_SCHLUESSEL_COLLECTION)
  if (!indexBereit) {
    indexBereit = Promise.all([
      col.createIndex({ kennung: 1 }, { unique: true, name: 'kennung_unique' }),
      col.createIndex({ userEmail: 1 }, { name: 'userEmail' }),
      col.createIndex({ schluesselHash: 1 }, { name: 'schluesselHash' }),
      col.createIndex({ codeHash: 1 }, { name: 'codeHash' }),
    ])
  }
  await indexBereit
  return col
}

export function mongoGeraeteSchluessel(): GeraeteSchluesselSpeicher {
  return {
    async anfrageAnlegen(a) {
      await (await sammlung()).insertOne({ ...a, schluesselHash: null, zuletztBenutzt: null })
    },
    async anfrageFinden(codeHash) {
      const doc = await (await sammlung()).findOne({ codeHash, schluesselHash: null })
      if (!doc || doc.challenge === null || doc.codeGueltigBis === null) return null
      const anfrage: GeraeteAnfrage = {
        kennung: doc.kennung, userEmail: doc.userEmail, geraetName: doc.geraetName, codeHash,
        challenge: doc.challenge, codeGueltigBis: doc.codeGueltigBis, angelegtAm: doc.angelegtAm,
      }
      return anfrage
    },
    async aktivieren(kennung, codeHash, schluesselHash, jetzt) {
      const r = await (await sammlung()).updateOne(
        { kennung, codeHash, schluesselHash: null },
        { $set: { schluesselHash, codeHash: null, challenge: null, codeGueltigBis: null, zuletztBenutzt: jetzt } },
      )
      return r.matchedCount === 1
    },
    async inhaber(schluesselHash) {
      const doc = await (await sammlung()).findOne({ schluesselHash })
      return doc ? { kennung: doc.kennung, userEmail: doc.userEmail } : null
    },
    async benutzt(kennung, jetzt) {
      await (await sammlung()).updateOne({ kennung }, { $set: { zuletztBenutzt: jetzt } })
    },
    async liste(userEmail) {
      const docs = await (await sammlung())
        .find({ userEmail, schluesselHash: { $ne: null } })
        .sort({ angelegtAm: 1 })
        .toArray()
      return docs.map((d) => ({ kennung: d.kennung, geraetName: d.geraetName, angelegtAm: d.angelegtAm, zuletztBenutzt: d.zuletztBenutzt }))
    },
    async entfernen(userEmail, kennung) {
      const r = await (await sammlung()).deleteOne({ userEmail, kennung })
      return r.deletedCount === 1
    },
    async abgelaufeneEntfernen(jetzt) {
      const r = await (await sammlung()).deleteMany({ schluesselHash: null, codeGueltigBis: { $lt: jetzt } })
      return r.deletedCount
    },
  }
}
