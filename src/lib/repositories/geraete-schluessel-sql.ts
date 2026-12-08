/**
 * @fileoverview Domaene `geraete_schluessel` in PostgreSQL/PGlite (Welle O4, H1).
 */

import 'server-only'
import { and, asc, eq, isNotNull, isNull, lt } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { geraeteSchluessel as g } from '@/lib/db/schema'
import type { GeraeteSchluesselSpeicher } from './geraete-schluessel-speicher'

export function sqlGeraeteSchluessel(db: Datenbank): GeraeteSchluesselSpeicher {
  return {
    async anfrageAnlegen(a) {
      await db.insert(g).values({ ...a, schluesselHash: null, zuletztBenutzt: null })
    },
    async anfrageFinden(codeHash) {
      const [z] = await db.select().from(g).where(and(eq(g.codeHash, codeHash), isNull(g.schluesselHash))).limit(1)
      if (!z || z.challenge === null || z.codeGueltigBis === null) return null
      return {
        kennung: z.kennung, userEmail: z.userEmail, geraetName: z.geraetName, codeHash,
        challenge: z.challenge, codeGueltigBis: z.codeGueltigBis, angelegtAm: z.angelegtAm,
      }
    },
    async aktivieren(kennung, codeHash, schluesselHash, jetzt) {
      const zeilen = await db
        .update(g)
        .set({ schluesselHash, codeHash: null, challenge: null, codeGueltigBis: null, zuletztBenutzt: jetzt })
        .where(and(eq(g.kennung, kennung), eq(g.codeHash, codeHash), isNull(g.schluesselHash)))
        .returning({ kennung: g.kennung })
      return zeilen.length === 1
    },
    async inhaber(schluesselHash) {
      const [z] = await db.select({ kennung: g.kennung, userEmail: g.userEmail }).from(g).where(eq(g.schluesselHash, schluesselHash)).limit(1)
      return z ?? null
    },
    async benutzt(kennung, jetzt) {
      await db.update(g).set({ zuletztBenutzt: jetzt }).where(eq(g.kennung, kennung))
    },
    async liste(userEmail) {
      return db
        .select({ kennung: g.kennung, geraetName: g.geraetName, angelegtAm: g.angelegtAm, zuletztBenutzt: g.zuletztBenutzt })
        .from(g)
        .where(and(eq(g.userEmail, userEmail), isNotNull(g.schluesselHash)))
        .orderBy(asc(g.angelegtAm))
    },
    async entfernen(userEmail, kennung) {
      const zeilen = await db.delete(g).where(and(eq(g.userEmail, userEmail), eq(g.kennung, kennung))).returning({ kennung: g.kennung })
      return zeilen.length === 1
    },
    async abgelaufeneEntfernen(jetzt) {
      const zeilen = await db.delete(g).where(and(isNull(g.schluesselHash), lt(g.codeGueltigBis, jetzt))).returning({ kennung: g.kennung })
      return zeilen.length
    },
  }
}
