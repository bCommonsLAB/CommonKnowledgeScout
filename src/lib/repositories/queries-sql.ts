/**
 * @fileoverview Domaene `queries` in PostgreSQL/PGlite (Welle P3): Fragen-Log und Cache.
 * Schnittstelle in `queries-speicher.ts`, Tabelle in `src/lib/db/schema/chats-fragen.ts`;
 * Verwaltung in `queries-verwaltung-sql.ts`.
 *
 * Gesuchte Felder stehen in Spalten, der Rest des `QueryLog` in `daten`. Zeiten
 * der Retrieval-Schritte liegen dort als ISO-Text und kommen mit `Date` zurueck.
 * Felder mit `undefined` fehlen in `daten` (MongoDB schreibt `null`).
 */

import 'server-only'
import { and, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { queries } from '@/lib/db/schema'
import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import type { VerbrauchZeile } from '@/lib/verbrauch/rechnen'
import type { FrageZeile } from '@/lib/db/queries-popular'
import type { FragenBesitz, FragenSpeicher } from './queries-speicher'
import { MIT_ANTWORT, NICHT_ENTFERNT, sqlFragenVerwaltung } from './queries-verwaltung-sql'

export type FragenZeile = typeof queries.$inferSelect
type Spalten = Omit<FragenZeile, 'daten'>
const t = queries
const SPALTEN = ['queryId', 'libraryId', 'userEmail', 'sessionId', 'chatId', 'createdAt', 'status', 'question', 'cacheHash', 'cacheInvalidatedAt'] as const

function teile(felder: Partial<QueryLog>): { spalten: Partial<Spalten>; daten: Record<string, unknown> } {
  const spalten: Record<string, unknown> = {}
  const daten: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(felder)) {
    if (v === undefined) continue
    if ((SPALTEN as readonly string[]).includes(k)) spalten[k] = v
    else daten[k] = v
  }
  return { spalten: spalten as Partial<Spalten>, daten }
}

const datum = (w: unknown) => (typeof w === 'string' ? new Date(w) : w)
function schrittMitDatum(s: QueryRetrievalStep): QueryRetrievalStep {
  const r = { ...s } as Record<string, unknown>
  for (const k of ['startedAt', 'endedAt']) if (r[k] !== undefined) r[k] = datum(r[k])
  return r as unknown as QueryRetrievalStep
}

export function alsLog(z: FragenZeile): QueryLog {
  const log = { ...(z.daten as Record<string, unknown>) } as unknown as QueryLog
  for (const k of SPALTEN) if (z[k] !== null) (log as unknown as Record<string, unknown>)[k] = z[k]
  if (Array.isArray(log.retrieval)) log.retrieval = log.retrieval.map(schrittMitDatum)
  return log
}

const besitzt = (b: FragenBesitz): SQL => ('userEmail' in b ? eq(t.userEmail, b.userEmail) : eq(t.sessionId, b.sessionId))

/** Nur die genannten Schluessel, die das Objekt hat (wie eine MongoDB-Projektion auf Punkt-Pfade). */
function nimm(wert: unknown, schluessel: string[]): Record<string, unknown> | undefined {
  if (wert === null || typeof wert !== 'object') return undefined
  return Object.fromEntries(schluessel.filter((k) => k in wert).map((k) => [k, (wert as Record<string, unknown>)[k]]))
}

/** Verbrauchsfelder aus `daten`, ohne grosse Teile (Prompt-Text, Antwort) zu laden. */
const VERBRAUCH = {
  tokenUsage: sql<unknown>`${t.daten}->'tokenUsage'`,
  cacheParams: sql<unknown>`${t.daten}->'cacheParams'`,
  queryType: sql<unknown>`${t.daten}->'queryType'`,
  hatQueryType: sql<boolean>`${t.daten} ? 'queryType'`,
  prompt: sql<unknown>`case when ${t.daten} ? 'prompt' then jsonb_build_object('model', ${t.daten}->'prompt'->'model') - case when ${t.daten}->'prompt' ? 'model' then '' else 'model' end end`,
  retrieval: sql<unknown>`case when jsonb_typeof(${t.daten}->'retrieval') = 'array' then (select coalesce(jsonb_agg(case when s ? 'cacheFound' then jsonb_build_object('cacheFound', s->'cacheFound') else '{}'::jsonb end), '[]'::jsonb) from jsonb_array_elements(${t.daten}->'retrieval') s) end`,
}

export function sqlFragen(db: Datenbank): FragenSpeicher {
  return {
    async anlegen(log) {
      const { spalten, daten } = teile(log)
      await db.insert(t).values({ ...(spalten as Spalten), daten })
    },
    async schrittAnhaengen(queryId, schritt) {
      const neu = JSON.stringify([schritt])
      await db.update(t)
        .set({ daten: sql`jsonb_set(${t.daten}, '{retrieval}', coalesce(${t.daten}->'retrieval', '[]'::jsonb) || ${neu}::jsonb)` })
        .where(and(eq(t.queryId, queryId), NICHT_ENTFERNT))
    },
    async teilweiseAendern(queryId, felder) {
      const { spalten, daten } = teile(felder)
      await db.update(t).set({ ...spalten, daten: sql`${t.daten} || ${JSON.stringify(daten)}::jsonb` }).where(and(eq(t.queryId, queryId), NICHT_ENTFERNT))
    },
    async lesen(libraryId, queryId) {
      const [z] = await db.select().from(t).where(and(eq(t.queryId, queryId), eq(t.libraryId, libraryId), NICHT_ENTFERNT))
      return z ? alsLog(z) : null
    },
    async juengste(besitz, ort, limit) {
      const wo = 'chatId' in ort ? eq(t.chatId, ort.chatId) : eq(t.libraryId, ort.libraryId)
      const zeilen = await db.select().from(t).where(and(besitzt(besitz), wo, NICHT_ENTFERNT)).orderBy(desc(t.createdAt), t.queryId).limit(limit)
      return zeilen.map(alsLog)
    },
    async loeschen(queryId, bedingung) {
      const wer = 'libraryId' in bedingung ? eq(t.libraryId, bedingung.libraryId) : besitzt(bedingung)
      const weg = await db.delete(t).where(and(eq(t.queryId, queryId), wer)).returning({ queryId: t.queryId })
      return weg.length > 0
    },
    async cacheTreffer(cacheHash, libraryId) {
      const [z] = await db.select().from(t)
        .where(and(eq(t.cacheHash, cacheHash), eq(t.libraryId, libraryId), MIT_ANTWORT, sql`${t.cacheInvalidatedAt} is null`))
        .orderBy(desc(t.createdAt)).limit(1)
      return z ? alsLog(z) : null
    },
    async fragenSeit(libraryId, seit, max) {
      const zeilen = await db.select({
        question: t.question,
        queryType: sql<string | null>`${t.daten}->>'queryType'`,
        cacheParams: sql<FrageZeile['cacheParams'] | null>`case when ${t.daten} ? 'cacheParams' then jsonb_strip_nulls(jsonb_build_object('queryType', ${t.daten}->'cacheParams'->'queryType', 'facetsSelected', case when ${t.daten} #> '{cacheParams,facetsSelected,fileId}' is not null then jsonb_build_object('fileId', ${t.daten} #> '{cacheParams,facetsSelected,fileId}') end)) end`,
      }).from(t).where(and(eq(t.libraryId, libraryId), gte(t.createdAt, seit))).orderBy(desc(t.createdAt)).limit(max)
      return zeilen.map((z) => ({ question: z.question, ...(z.queryType !== null ? { queryType: z.queryType } : {}), ...(z.cacheParams ? { cacheParams: z.cacheParams } : {}) }))
    },
    async verbrauchZeilen(libraryId, von, bis, max) {
      const zeilen = await db.select({ createdAt: t.createdAt, userEmail: t.userEmail, sessionId: t.sessionId, ...VERBRAUCH })
        .from(t).where(and(eq(t.libraryId, libraryId), gte(t.createdAt, von), lt(t.createdAt, bis), eq(t.status, 'ok')))
        .orderBy(desc(t.createdAt)).limit(max)
      return zeilen.map((z) => {
        const teil: Record<string, unknown> = {
          tokenUsage: nimm(z.tokenUsage, ['totalTokens', 'cost']), cacheParams: nimm(z.cacheParams, ['llmModel', 'queryType']),
          prompt: z.prompt ?? undefined, retrieval: z.retrieval ?? undefined,
        }
        if (z.hatQueryType) teil.queryType = z.queryType
        if (z.userEmail !== null) teil.userEmail = z.userEmail
        if (z.sessionId !== null) teil.sessionId = z.sessionId
        const zeile = Object.fromEntries(Object.entries(teil).filter(([, w]) => w !== undefined))
        return { createdAt: z.createdAt, ...zeile } as VerbrauchZeile
      })
    },
    async eintragOhneErsteller(libraryId, queryId) {
      const [z] = await db.select().from(t).where(and(eq(t.queryId, queryId), eq(t.libraryId, libraryId), NICHT_ENTFERNT))
      if (!z) return null
      const { userEmail: _u, sessionId: _s, ...ohne } = alsLog(z)
      return ohne
    },
    ...sqlFragenVerwaltung(db),
  }
}
