/**
 * @fileoverview Verwaltungssicht auf das Fragen-Log in PostgreSQL/PGlite (Welle P3).
 *
 * Teil der SQL-Umsetzung von `queries-speicher.ts` (eingebunden in
 * `queries-sql.ts`). Gleiche Regeln wie `queries-verwaltung-mongo.ts`: eine
 * Gruppe je Cache-Hash (ohne Hash je queryId), verwerfen setzt
 * `cache_invalidated_at` auf alle Eintraege der Gruppe, nie loeschen.
 */

import 'server-only'
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { queries } from '@/lib/db/schema'
import type { FragenLogGruppe } from '@/lib/db/queries-verwaltung'
import type { QueryLog } from '@/types/query-log'
import { zeilenAus } from './sql-zeilen'
import type { FragenSpeicher } from './queries-speicher'

const t = queries

/** Antwort (nicht leer) oder Themenuebersicht vorhanden — nur solche Eintraege sind Cache-Kandidaten. */
export const MIT_ANTWORT = sql`(coalesce(${t.daten}->>'answer', '') <> '' or coalesce(jsonb_typeof(${t.daten}->'storyTopicsData'), 'null') <> 'null')`
const NICHT_VERWORFEN = isNull(t.cacheInvalidatedAt)
const GRUPPE = sql`coalesce(${t.cacheHash}, ${t.queryId})`

interface GruppenZeile {
  query_id: string; question: string; short_title: string | null; created_at: Date | string; status: QueryLog['status']
  cache_hash: string | null; cache_params: QueryLog['cacheParams'] | null; cache_invalidated_at: Date | string | null
  anzahl_quellen: number; anzahl_eintraege: number | string
}

type Verwaltung = Pick<FragenSpeicher, 'gruppen' | 'gueltigeAntworten' | 'verwerfen'>

export function sqlFragenVerwaltung(db: Datenbank): Verwaltung {
  return {
    async gruppen(filter, max) {
      const suche = filter.suche?.trim()
      const bedingung = and(
        eq(t.libraryId, filter.libraryId), MIT_ANTWORT,
        suche ? sql`strpos(lower(${t.question}), lower(${suche})) > 0` : undefined,
        filter.nurTreffer ? NICHT_VERWORFEN : undefined,
      )
      const ergebnis = await db.execute(sql`
        select * from (
          select ${t.queryId} as query_id, ${t.question} as question, ${t.daten}->>'shortTitle' as short_title,
            ${t.createdAt} as created_at, ${t.status} as status, ${t.cacheHash} as cache_hash,
            ${t.daten}->'cacheParams' as cache_params, ${t.cacheInvalidatedAt} as cache_invalidated_at,
            case when jsonb_typeof(${t.daten}->'references') = 'array' then jsonb_array_length(${t.daten}->'references') else 0 end as anzahl_quellen,
            count(*) over (partition by ${GRUPPE}) as anzahl_eintraege,
            row_number() over (partition by ${GRUPPE} order by ${t.createdAt} desc) as nr
          from ${t} where ${bedingung}
        ) g where nr = 1 order by created_at desc limit ${max}`)
      return zeilenAus<GruppenZeile>(ergebnis).map((z): FragenLogGruppe => ({
        queryId: z.query_id, question: z.question, shortTitle: z.short_title, createdAt: new Date(z.created_at), status: z.status,
        cacheHash: z.cache_hash, cacheParams: z.cache_params,
        cacheInvalidatedAt: z.cache_invalidated_at === null ? null : new Date(z.cache_invalidated_at),
        anzahlQuellen: Number(z.anzahl_quellen), anzahlEintraege: Number(z.anzahl_eintraege),
      }))
    },
    async gueltigeAntworten(libraryId) {
      const [z] = await db.select({ anzahl: sql<number | string>`count(distinct ${GRUPPE})` }).from(t)
        .where(and(eq(t.libraryId, libraryId), MIT_ANTWORT, NICHT_VERWORFEN))
      return Number(z?.anzahl ?? 0)
    },
    async verwerfen(libraryId, ziel, zeitpunkt) {
      const noch = and(eq(t.libraryId, libraryId), NICHT_VERWORFEN, MIT_ANTWORT)
      const setzen = async (zusatz?: ReturnType<typeof or>) =>
        (await db.update(t).set({ cacheInvalidatedAt: zeitpunkt }).where(and(noch, zusatz)).returning({ queryId: t.queryId })).length
      if ('alle' in ziel) return { verworfen: await setzen() }
      const treffer = ziel.queryIds.length === 0 ? [] : await db.select({ queryId: t.queryId, cacheHash: t.cacheHash }).from(t)
        .where(and(eq(t.libraryId, libraryId), inArray(t.queryId, ziel.queryIds)))
      const hashes = [...new Set(treffer.map((z) => z.cacheHash).filter((h): h is string => typeof h === 'string' && h.length > 0))]
      const ohneHash = treffer.filter((z) => !z.cacheHash).map((z) => z.queryId)
      if (hashes.length === 0 && ohneHash.length === 0) return { verworfen: 0, gefunden: 0 }
      const ziele = or(
        hashes.length > 0 ? inArray(t.cacheHash, hashes) : undefined,
        ohneHash.length > 0 ? inArray(t.queryId, ohneHash) : undefined,
      )
      return { verworfen: await setzen(ziele), gefunden: treffer.length }
    },
  }
}
