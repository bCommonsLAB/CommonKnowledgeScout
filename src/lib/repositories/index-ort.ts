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
 */
import type { Collection, Document } from 'mongodb'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { Library } from '@/types/library'
import { sqlIndex, type SqlIndex } from './index-sql'

export interface IndexOrt {
  libraryId: string
  /** Nur fuer die MongoDB-Umsetzung: Name der Index-Sammlung dieser Instanz. */
  sammlung: string
}

/** Library-Felder, aus denen der Ort folgt. */
export type IndexLibrary = Pick<Library, 'id'> & { config?: Library['config'] }

/**
 * Index-Ort einer Library. Wirft, wenn die Konfiguration keinen
 * Sammlungsnamen traegt (wie bisher `getVectorCollectionName`: die Library
 * muss einmal geladen und damit migriert sein).
 */
export function indexOrtFuer(library: IndexLibrary): IndexOrt {
  if (!library?.id) throw new Error('Index-Ort: Library ohne Kennung')
  const sammlung = library.config?.chat?.vectorStore?.collectionName
  if (!sammlung || sammlung.trim().length === 0) {
    throw new Error(
      `Collection-Name nicht in Config gefunden für Library ${library.id}. ` +
      `Die Library muss migriert werden. Bitte Library einmal laden, um automatische Migration auszulösen.`,
    )
  }
  return { libraryId: library.id, sammlung }
}

export interface IndexUmsetzungen<T> {
  mongodb: (sammlung: Collection<Document>, ort: IndexOrt) => Promise<T>
  postgres: (index: SqlIndex) => Promise<T>
}

/** Fuehrt die Abfrage in der Umsetzung nach `KS_DB_MODE` aus. */
export async function waehleIndex<T>(ort: IndexOrt, u: IndexUmsetzungen<T>): Promise<T> {
  const lauf = await waehleUmsetzung<() => Promise<T>>({
    mongodb: () => async () => {
      // Dynamisch, damit vector-repo (Sammlungs-Zwischenspeicher) nicht im Kreis laedt.
      const { getCollectionOnly } = await import('./vector-repo')
      return u.mongodb(await getCollectionOnly(ort.sammlung), ort)
    },
    postgres: (db) => () => u.postgres(sqlIndex(db, ort.libraryId)),
  })
  return lauf()
}
