/**
 * @fileoverview Wo der Index einer Library liegt, und Wahl der Umsetzung (Welle P6).
 *
 * Bis P6 gaben Routen und Dienste den Namen der MongoDB-Sammlung
 * (`libraryKey`) an die Index-Repos. Das ist eine Form der Datenbank, nicht
 * der Library (Plan `library-lebenszyklus` §11.3). Die Repos bekommen jetzt
 * einen `IndexOrt`: die Library-Kennung, dazu der Sammlungsname, den die
 * MongoDB-Umsetzung aus der Library-Konfiguration ableitet
 * (`config.chat.vectorStore.collectionName`, Einstellung der Instanz). Die
 * SQL-Umsetzung und eine spaetere Umsetzung ueber die Web-Instanz lesen nur
 * `libraryId`.
 *
 * `waehleIndex` ist die eine Stelle, an der ein Index-Repo zwischen MongoDB
 * und SQL waehlt (ueber `waehleUmsetzung`, Modus nur in `src/lib/db/`).
 *
 * Welle H2: Die Wahl gilt je Library. Fuer eine verbundene Library gehen die
 * lesenden Abfragen der Galerie ueber `indexLesen` an ihre Web-Instanz
 * (`index-web.ts`), Welle H3: Vektoren schreiben und entfernen ueber
 * `indexSchreiben`; jede andere Index-Abfrage wirft fuer sie laut.
 */

import 'server-only'
import type { Collection, Document } from 'mongodb'
import { brauchtMongoForm, waehleUmsetzung, type WebInstanzOrt } from '@/lib/db/umsetzung'
import type { Library } from '@/types/library'
import { sqlIndex, type SqlIndex } from './index-sql'

export interface IndexOrt {
  libraryId: string
  /**
   * Nur fuer die MongoDB-Umsetzung: Name der Index-Sammlung dieser Instanz.
   * `null` unter `postgres`, wenn die Library keinen traegt (neu auf dem
   * Desktop angelegt); die MongoDB-Umsetzung liest ihn ueber `mongoSammlung`.
   */
  sammlung: string | null
}

/** Library-Felder, aus denen der Ort folgt. */
export type IndexLibrary = Pick<Library, 'id'> & { config?: Library['config'] }

const OHNE_SAMMLUNG =
  'Die Library muss migriert werden. Bitte Library einmal laden, um automatische Migration auszulösen.'

/**
 * Index-Ort einer Library. Unter `mongodb` wirft die Funktion, wenn die
 * Konfiguration keinen Sammlungsnamen traegt (wie bisher
 * `getVectorCollectionName`: die Library muss einmal geladen und damit
 * migriert sein). Unter `postgres` ist der Name nicht noetig (Welle O3).
 */
export function indexOrtFuer(library: IndexLibrary): IndexOrt {
  if (!library?.id) throw new Error('Index-Ort: Library ohne Kennung')
  const name = library.config?.chat?.vectorStore?.collectionName
  const sammlung = name && name.trim().length > 0 ? name : null
  if (sammlung === null && brauchtMongoForm()) {
    throw new Error(`Collection-Name nicht in Config gefunden für Library ${library.id}. ${OHNE_SAMMLUNG}`)
  }
  return { libraryId: library.id, sammlung }
}

/** Sammlungsname fuer die MongoDB-Umsetzung; wirft, wenn der Ort keinen traegt. */
export function mongoSammlung(ort: IndexOrt): string {
  if (ort.sammlung === null) {
    throw new Error(`Collection-Name nicht in Config gefunden für Library ${ort.libraryId}. ${OHNE_SAMMLUNG}`)
  }
  return ort.sammlung
}

export interface IndexUmsetzungen<T> {
  mongodb: (sammlung: Collection<Document>, ort: IndexOrt) => Promise<T>
  postgres: (index: SqlIndex) => Promise<T>
}

/**
 * Fuehrt die Abfrage in der Umsetzung nach `KS_DB_MODE` aus. Fuer eine
 * verbundene Library gibt es hier keine Umsetzung: Die Wahl wirft, ausser die
 * Abfrage geht ueber `indexLesen`.
 */
export async function waehleIndex<T>(ort: IndexOrt, u: IndexUmsetzungen<T>): Promise<T> {
  const lauf = await waehleUmsetzung<() => Promise<T>>({
    mongodb: () => async () => {
      // Dynamisch, damit vector-repo (Sammlungs-Zwischenspeicher) nicht im Kreis laedt.
      const { getCollectionOnly } = await import('./vector-repo')
      return u.mongodb(await getCollectionOnly(mongoSammlung(ort)), ort)
    },
    postgres: (db) => () => u.postgres(sqlIndex(db, ort.libraryId)),
  }, { libraryId: ort.libraryId })
  return lauf()
}

/**
 * Index-Abfrage mit dritter Umsetzung (Welle H2 lesen, H3 schreiben): fuer
 * eine verbundene Library `web`, sonst `lokal` (die bisherige Abfrage ueber
 * `waehleIndex`).
 */
export async function indexLesen<T>(ort: IndexOrt, web: (w: WebInstanzOrt) => Promise<T>, lokal: () => Promise<T>): Promise<T> {
  const lauf = await waehleUmsetzung<() => Promise<T>>(
    { mongodb: () => lokal, postgres: () => lokal, webInstanz: (w) => () => web(w) },
    { libraryId: ort.libraryId },
  )
  return lauf()
}

/** Schreibende Index-Abfrage mit dritter Umsetzung (Welle H3); Wahl wie `indexLesen`. */
export const indexSchreiben = indexLesen
