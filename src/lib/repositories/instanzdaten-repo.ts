/**
 * @fileoverview Lesesicht fuer die Instanz-Sicherung einer Library (ADR 0015, UC14, E16).
 *
 * @description
 * Was eine Instanz zu einer Library fuehrt und nicht aus dem Ordner
 * aufbaubar ist: Mitglieder und Zugangsanfragen, Sterne, Kommentare, Chats,
 * Fragen, Verbrauch. Diese Sicht liest die Datensaetze roh (wie gespeichert),
 * Sammlung fuer Sammlung, als Strom — ohne Indizes anzulegen und ohne etwas
 * zu veraendern. Jobs, Sitzungen und Caches reisen nicht und stehen nicht hier.
 *
 * Die Namen der Sammlungen gehoeren den jeweiligen Repos; wo ein Repo seinen
 * Namen nicht exportiert, steht er hier mit Verweis (Muster `admin/alle-libraries.ts`).
 *
 * @module repositories
 */

import 'server-only'
import type { Document } from 'mongodb'
import type { InstanzBereich, ZeilenArt } from '@/lib/library/instanzdaten-format'
import { getCollection } from '@/lib/mongodb-service'
import { getErschliessungVerbrauchCollectionName } from './erschliessung-verbrauch-repo'
import { SOURCE_COMMENTS_COLLECTION } from './source-comments-repo'
import { SOURCE_USER_STATES_COLLECTION } from './source-user-states-repo'

interface Quelle {
  art: ZeilenArt
  sammlung: (libraryId: string) => string
  /** false = die Sammlung gehoert der Library allein (Name traegt die Id). */
  filterNachLibrary: boolean
}

const QUELLEN: Record<InstanzBereich, Quelle[]> = {
  mitglieder: [
    { art: 'mitglied', sammlung: () => 'library_members', filterNachLibrary: true }, // library-members-repo.ts
    { art: 'zugangsanfrage', sammlung: () => 'library_access_requests', filterNachLibrary: true }, // library-access-repo.ts
  ],
  sterne: [{ art: 'stern', sammlung: () => SOURCE_USER_STATES_COLLECTION, filterNachLibrary: true }],
  kommentare: [{ art: 'kommentar', sammlung: () => SOURCE_COMMENTS_COLLECTION, filterNachLibrary: true }],
  chats: [{ art: 'chat', sammlung: () => 'chats', filterNachLibrary: true }], // db/chats-repo.ts
  fragen: [{ art: 'frage', sammlung: () => 'queries', filterNachLibrary: true }], // db/queries-repo.ts
  verbrauch: [{ art: 'verbrauch', sammlung: getErschliessungVerbrauchCollectionName, filterNachLibrary: false }],
}

export interface InstanzDatensatz {
  art: ZeilenArt
  daten: Document
}

/** Sammlung, in der eine Datenzeile dieser Art liegt (fuer den Import). */
export function sammlungFuerArt(art: ZeilenArt, libraryId: string): { name: string; filterNachLibrary: boolean } {
  for (const quellen of Object.values(QUELLEN)) {
    const quelle = quellen.find((q) => q.art === art)
    if (quelle) return { name: quelle.sammlung(libraryId), filterNachLibrary: quelle.filterNachLibrary }
  }
  throw new Error(`Keine Sammlung fuer Zeilen der Art "${art}"`)
}

/** Alle Datensaetze eines Bereichs, in stabiler Reihenfolge (`_id`). */
export async function* leseInstanzBereich(libraryId: string, bereich: InstanzBereich): AsyncGenerator<InstanzDatensatz> {
  for (const quelle of QUELLEN[bereich]) {
    const col = await getCollection<Document>(quelle.sammlung(libraryId))
    const cursor = col.find(quelle.filterNachLibrary ? { libraryId } : {}).sort({ _id: 1 })
    for await (const daten of cursor) yield { art: quelle.art, daten }
  }
}
