/**
 * @fileoverview Domaene `source_user_states` (Sterne) in PostgreSQL/PGlite, Welle P3.
 * Schnittstelle in `source-user-states-speicher.ts`, Tabelle in
 * `src/lib/db/schema/sterne-kommentare.ts`.
 *
 * Eigene Zustaende kommen nach `created_at` und `file_id` (MongoDB: natuerliche
 * Reihenfolge, also Einfuegereihenfolge).
 */

import 'server-only'
import { and, asc, count, eq, gte, inArray } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { sourceUserStates } from '@/lib/db/schema'
import type { SourceUserStateValue } from '@/types/source-user-state'
import type { SterneSpeicher } from './source-user-states-speicher'

const ZUSTAENDE: ReadonlySet<string> = new Set<SourceUserStateValue>(['favorite', 'not_important'])

function alsZustand(wert: string): SourceUserStateValue {
  if (!ZUSTAENDE.has(wert)) throw new Error(`source_user_states: unbekannter Zustand "${wert}"`)
  return wert as SourceUserStateValue
}

export function sqlSterne(db: Datenbank): SterneSpeicher {
  const t = sourceUserStates
  const eintrag = (libraryId: string, fileId: string, userEmail: string) =>
    and(eq(t.libraryId, libraryId), eq(t.fileId, fileId), eq(t.userEmail, userEmail))

  return {
    async eigeneZustaende(libraryId, userEmail) {
      const zeilen = await db.select({ fileId: t.fileId, state: t.state }).from(t)
        .where(and(eq(t.libraryId, libraryId), eq(t.userEmail, userEmail)))
        .orderBy(asc(t.createdAt), asc(t.fileId))
      return zeilen.map((z) => ({ fileId: z.fileId, state: alsZustand(z.state) }))
    },
    async zustandSetzen(libraryId, fileId, userEmail, state, jetzt, userDisplayName) {
      const aenderung = userDisplayName ? { state, updatedAt: jetzt, userDisplayName } : { state, updatedAt: jetzt }
      await db.insert(t)
        .values({ libraryId, fileId, userEmail, state, userDisplayName: userDisplayName || null, createdAt: jetzt, updatedAt: jetzt })
        .onConflictDoUpdate({ target: [t.libraryId, t.fileId, t.userEmail], set: aenderung })
    },
    async zustandLoeschen(libraryId, fileId, userEmail) {
      await db.delete(t).where(eintrag(libraryId, fileId, userEmail))
    },
    async anzeigenameNachziehen(libraryId, userEmail, userDisplayName) {
      await db.update(t).set({ userDisplayName }).where(and(eq(t.libraryId, libraryId), eq(t.userEmail, userEmail)))
    },
    async sterneJeQuelle(libraryId, fileIds) {
      if (fileIds.length === 0) return []
      const zeilen = await db.select({ fileId: t.fileId, userEmail: t.userEmail, userDisplayName: t.userDisplayName }).from(t)
        .where(and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds), eq(t.state, 'favorite')))
        .orderBy(asc(t.fileId), asc(t.userEmail))
      return zeilen.map((z) => ({ fileId: z.fileId, userEmail: z.userEmail, userDisplayName: z.userDisplayName ?? undefined }))
    },
    async quellenMitMindestSternen(libraryId, k) {
      const zeilen = await db.select({ fileId: t.fileId }).from(t)
        .where(and(eq(t.libraryId, libraryId), eq(t.state, 'favorite')))
        .groupBy(t.fileId)
        .having(gte(count(), k))
      return zeilen.map((z) => z.fileId).filter((id) => id.length > 0)
    },
    async anzahlZuQuellen(libraryId, fileIds) {
      return db.$count(t, and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds)))
    },
    async loescheZuQuellen(libraryId, fileIds) {
      return (await db.delete(t).where(and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds))).returning({ fileId: t.fileId })).length
    },
  }
}
