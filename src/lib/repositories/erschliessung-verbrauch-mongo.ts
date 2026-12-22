/**
 * @fileoverview Domaene `erschliessung_verbrauch` in MongoDB (Welle K4/K5):
 * eine Sammlung je Library. Schnittstelle in `erschliessung-verbrauch-speicher.ts`.
 *
 * Lesewege gehen OHNE `createIndex` an die Sammlung: Vorschau und Stichprobe
 * des Nachtrags lesen jede Library der Plattform und duerfen dort nichts anlegen.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { ErschliessungVerbrauchDocument } from './erschliessung-verbrauch-repo'
import type { ErschliessungVerbrauchSpeicher, VerbrauchAuswertungsEintrag, VerbrauchGemessenRoh } from './erschliessung-verbrauch-speicher'

const collectionCache = new Map<string, Collection<ErschliessungVerbrauchDocument>>()
const indexCache = new Set<string>()

export function getErschliessungVerbrauchCollectionName(libraryId: string): string {
  return `erschliessung_verbrauch__${libraryId}`
}

async function nurLesen(libraryId: string): Promise<Collection<ErschliessungVerbrauchDocument>> {
  const name = getErschliessungVerbrauchCollectionName(libraryId)
  const cached = collectionCache.get(name)
  if (cached) return cached
  const col = await getCollection<ErschliessungVerbrauchDocument>(name)
  collectionCache.set(name, col)
  return col
}

/** Fuer Schreibwege: legt Indizes und damit die Sammlung an. */
async function zumSchreiben(libraryId: string): Promise<Collection<ErschliessungVerbrauchDocument>> {
  const col = await nurLesen(libraryId)
  const name = getErschliessungVerbrauchCollectionName(libraryId)
  if (!indexCache.has(name)) {
    await col.createIndex({ jobId: 1, schritt: 1, herkunft: 1 }, { unique: true })
    await col.createIndex({ zeit: -1 })
    indexCache.add(name)
  }
  return col
}

function istDoppelterSchluessel(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000
}

const grund = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function mongoErschliessungVerbrauch(): ErschliessungVerbrauchSpeicher {
  return {
    async haengeAufrufAn(schluessel, aufruf, jetzt) {
      const col = await zumSchreiben(schluessel.libraryId)
      const filter = { jobId: schluessel.jobId, schritt: schluessel.schritt, herkunft: 'gemessen' as const }
      const update = {
        $push: { aufrufe: aufruf },
        $set: { zeit: aufruf.zeit, updatedAt: jetzt },
        $setOnInsert: { libraryId: schluessel.libraryId, sourceItemId: schluessel.sourceItemId, createdAt: jetzt },
      }
      // Der Filter schliesst Eintraege aus, die diesen Aufruf schon tragen. Gibt es
      // den Eintrag MIT dem Aufruf, versucht der Upsert ein Einfuegen und scheitert
      // am eindeutigen Index — das ist „schon vorhanden". Zwei erste Aufrufe
      // zugleich laufen in denselben Fehler; der zweite Versuch trifft dann den Eintrag.
      for (let versuch = 0; versuch < 2; versuch += 1) {
        try {
          await col.updateOne({ ...filter, 'aufrufe.prozessId': { $ne: aufruf.prozessId } }, update, { upsert: true })
          return 'gespeichert'
        } catch (error) {
          if (!istDoppelterSchluessel(error)) throw error
          const vorhanden = await col.countDocuments({ ...filter, 'aufrufe.prozessId': aufruf.prozessId }, { limit: 1 })
          if (vorhanden > 0) return 'schon_vorhanden'
        }
      }
      throw new Error(`Verbrauch speichern: Eintrag ${schluessel.jobId}/${schluessel.schritt} liess sich nicht fortschreiben`)
    },
    async ersetzeAufrufe({ libraryId, jobId, schritt }, aufrufe, stand, jetzt) {
      const r = await (await nurLesen(libraryId)).updateOne(
        { jobId, schritt, herkunft: 'gemessen', updatedAt: stand }, { $set: { aufrufe, updatedAt: jetzt } },
      )
      return r.matchedCount === 1
    },
    async lese(libraryId, filter, limit) {
      const query: Record<string, unknown> = {}
      if (filter.jobId) query.jobId = filter.jobId
      if (filter.von || filter.bis) {
        query.zeit = { ...(filter.von ? { $gte: filter.von } : {}), ...(filter.bis ? { $lt: filter.bis } : {}) }
      }
      return (await nurLesen(libraryId)).find(query, { projection: { _id: 0 } }).sort({ zeit: -1 }).limit(limit).toArray()
    },
    async leseFuerAuswertung(libraryId, limit) {
      const projection = { _id: 0, jobId: 1, schritt: 1, sourceItemId: 1, zeit: 1, aufrufe: 1, herkunft: 1, hochrechnung: 1, updatedAt: 1 }
      return (await nurLesen(libraryId))
        .find({ herkunft: { $in: ['gemessen', 'hochgerechnet'] } }, { projection })
        .sort({ zeit: -1 }).limit(limit).toArray() as Promise<VerbrauchAuswertungsEintrag[]>
    },
    async leseProzessIds(libraryId) {
      return (await nurLesen(libraryId)).distinct('aufrufe.prozessId', { herkunft: 'gemessen' })
    },
    async leseGemessene(libraryId, limit) {
      const projection = { _id: 0, jobId: 1, schritt: 1, sourceItemId: 1, aufrufe: 1 }
      return (await nurLesen(libraryId)).find({ herkunft: 'gemessen' }, { projection }).limit(limit).toArray() as Promise<VerbrauchGemessenRoh[]>
    },
    async leseHochrechnungen(libraryId) {
      return (await nurLesen(libraryId)).find({ herkunft: 'hochgerechnet' }, { projection: { _id: 0 } }).toArray()
    },
    async ersetzeHochrechnung(libraryId, lauf, docs) {
      const col = await zumSchreiben(libraryId)
      if (docs.length > 0) {
        try {
          await col.insertMany(docs)
        } catch (error) {
          // Ein Teil kann schon stehen: wieder entfernen, sonst zaehlten die Sichten eine halbe Schaetzung als die juengste.
          try {
            await col.deleteMany({ herkunft: 'hochgerechnet', nachtragLauf: lauf })
          } catch (aufraeumen) {
            throw new Error(`Hochrechnung ${lauf}: Schreiben gescheitert (${grund(error)}), und der Teil-Lauf liess sich nicht entfernen (${grund(aufraeumen)}). Die Schaetzung dieser Library ist bis zum naechsten gelungenen Lauf unvollstaendig.`)
          }
          throw new Error(`Hochrechnung ${lauf}: Schreiben gescheitert (${grund(error)}). Der Teil-Lauf ist wieder entfernt; die Schaetzung des Vorgaengers gilt weiter.`)
        }
      }
      const aeltere = { herkunft: 'hochgerechnet' as const, nachtragLauf: { $lt: lauf } }
      try {
        const ersetzteLaeufe = (await col.distinct('nachtragLauf', aeltere)).filter((l): l is string => typeof l === 'string').sort()
        const geloescht = await col.deleteMany(aeltere)
        return { geschrieben: docs.length, ersetzt: geloescht.deletedCount, ersetzteLaeufe }
      } catch (error) {
        throw new Error(
          `Hochrechnung ${lauf}: ${docs.length} neue Eintraege sind geschrieben, die frueherer Laeufe liessen sich nicht entfernen (${grund(error)}). ` +
          'Die Sichten zaehlen nur den juengsten Lauf; der naechste gelungene Lauf raeumt auf.',
        )
      }
    },
  }
}
