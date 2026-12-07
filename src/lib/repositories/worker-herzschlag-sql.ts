/**
 * @fileoverview Domaene `worker_heartbeats` in PostgreSQL/PGlite (Welle P4).
 *
 * Statt des TTL-Index in MongoDB loescht das Schreiben Eintraege, die laenger
 * als `HERZSCHLAG_TTL_SEKUNDEN` still sind; ein fehlender Herzschlag gilt
 * ohnehin als tot.
 */

import 'server-only'
import { and, gte, inArray, lt } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { workerHeartbeats as h } from '@/lib/db/schema'
import { HERZSCHLAG_TTL_SEKUNDEN, type HerzschlagSpeicher } from './worker-herzschlag-speicher'

export function sqlHerzschlag(db: Datenbank): HerzschlagSpeicher {
  return {
    async schreiben(workerId, felder, jetzt) {
      await db.insert(h).values({ workerId, ...felder, startedAt: jetzt, lastSeen: jetzt })
        .onConflictDoUpdate({ target: h.workerId, set: { ...felder, lastSeen: jetzt } })
      await db.delete(h).where(lt(h.lastSeen, new Date(jetzt.getTime() - HERZSCHLAG_TTL_SEKUNDEN * 1000)))
    },
    async lebende(ids, cutoff) {
      // Wie `$in: []` in MongoDB: ohne Kennungen kein Treffer.
      if (ids.length === 0) return new Set<string>()
      const zeilen = await db.select({ workerId: h.workerId }).from(h).where(and(inArray(h.workerId, ids), gte(h.lastSeen, cutoff)))
      return new Set(zeilen.map((z) => z.workerId))
    },
  }
}
