/**
 * @fileoverview Domaene `erschliessung_verbrauch` in PostgreSQL/PGlite (Welle P1).
 * Schnittstelle in `erschliessung-verbrauch-speicher.ts`, Tabelle in
 * `src/lib/db/schema/erschliessung-verbrauch.ts` (eine fuer alle Libraries).
 *
 * Abweichung von MongoDB, gewollt: `ersetzeHochrechnung` laeuft in einer
 * Transaktion; scheitert ein Schritt, bleibt der alte Lauf ganz stehen.
 */

import 'server-only'
import { and, desc, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { erschliessungVerbrauch as t } from '@/lib/db/schema'
import type { VerbrauchAufruf, VerbrauchHerkunft, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import type { ErschliessungVerbrauchDocument } from './erschliessung-verbrauch-repo'
import type { ErschliessungVerbrauchSpeicher } from './erschliessung-verbrauch-speicher'
import { zeilenAus } from './sql-zeilen'

type Zeile = typeof t.$inferSelect

/** Zeile → Dokument wie aus MongoDB (ohne `_id`); leere Spalten fehlen. */
function alsDokument(z: Zeile): ErschliessungVerbrauchDocument {
  return {
    libraryId: z.libraryId, jobId: z.jobId, schritt: z.schritt as VerbrauchSchritt, sourceItemId: z.sourceItemId,
    herkunft: z.herkunft as VerbrauchHerkunft,
    ...(z.nachtragLauf !== null ? { nachtragLauf: z.nachtragLauf } : {}),
    ...(z.hochrechnung !== null ? { hochrechnung: z.hochrechnung as VerbrauchHochrechnung } : {}),
    zeit: z.zeit, aufrufe: z.aufrufe as VerbrauchAufruf[], createdAt: z.createdAt, updatedAt: z.updatedAt,
  }
}

const grund = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function sqlErschliessungVerbrauch(db: Datenbank): ErschliessungVerbrauchSpeicher {
  const nachLibrary = (libraryId: string, ...weitere: Array<SQL | undefined>) => and(eq(t.libraryId, libraryId), ...weitere)

  return {
    async haengeAufrufAn(s, aufruf, jetzt) {
      // Ein Ausdruck: legt den Eintrag an oder haengt den Aufruf an — ausser der
      // Eintrag traegt diese prozessId schon; dann liefert RETURNING keine Zeile.
      const zeilen = await db.insert(t).values({
        libraryId: s.libraryId, jobId: s.jobId, schritt: s.schritt, sourceItemId: s.sourceItemId, herkunft: 'gemessen',
        zeit: aufruf.zeit, aufrufe: [aufruf], createdAt: jetzt, updatedAt: jetzt,
      }).onConflictDoUpdate({
        target: [t.libraryId, t.jobId, t.schritt, t.herkunft],
        set: { aufrufe: sql`${t.aufrufe} || excluded.aufrufe`, zeit: aufruf.zeit, updatedAt: jetzt },
        setWhere: sql`NOT (${t.aufrufe} @> ${JSON.stringify([{ prozessId: aufruf.prozessId }])}::jsonb)`,
      }).returning({ id: t.id })
      return zeilen.length === 1 ? 'gespeichert' : 'schon_vorhanden'
    },
    async ersetzeAufrufe({ libraryId, jobId, schritt }, aufrufe, stand, jetzt) {
      const zeilen = await db.update(t).set({ aufrufe, updatedAt: jetzt })
        .where(nachLibrary(libraryId, eq(t.jobId, jobId), eq(t.schritt, schritt), eq(t.herkunft, 'gemessen'), eq(t.updatedAt, stand)))
        .returning({ id: t.id })
      return zeilen.length === 1
    },
    async lese(libraryId, filter, limit) {
      const zeilen = await db.select().from(t).where(nachLibrary(libraryId,
        filter.jobId ? eq(t.jobId, filter.jobId) : undefined,
        filter.von ? gte(t.zeit, filter.von) : undefined,
        filter.bis ? lt(t.zeit, filter.bis) : undefined,
      )).orderBy(desc(t.zeit)).limit(limit)
      return zeilen.map(alsDokument)
    },
    async leseFuerAuswertung(libraryId, limit) {
      const zeilen = await db.select().from(t)
        .where(nachLibrary(libraryId, inArray(t.herkunft, ['gemessen', 'hochgerechnet'])))
        .orderBy(desc(t.zeit)).limit(limit)
      return zeilen.map((z) => {
        const { jobId, schritt, sourceItemId, zeit, aufrufe, herkunft, hochrechnung, updatedAt } = alsDokument(z)
        return { jobId, schritt, sourceItemId, zeit, aufrufe, herkunft, ...(hochrechnung ? { hochrechnung } : {}), updatedAt }
      })
    },
    async leseProzessIds(libraryId) {
      const ergebnis = await db.execute(sql`
        SELECT DISTINCT a->>'prozessId' AS id
        FROM ${t}, jsonb_array_elements(${t.aufrufe}) AS a
        WHERE ${t.libraryId} = ${libraryId} AND ${t.herkunft} = 'gemessen'`)
      return zeilenAus<{ id: string }>(ergebnis).map((z) => z.id)
    },
    async leseGemessene(libraryId, limit) {
      const zeilen = await db.select().from(t).where(nachLibrary(libraryId, eq(t.herkunft, 'gemessen'))).limit(limit)
      return zeilen.map((z) => {
        const { jobId, schritt, sourceItemId, aufrufe } = alsDokument(z)
        return { jobId, schritt, sourceItemId, aufrufe }
      })
    },
    async leseHochrechnungen(libraryId) {
      return (await db.select().from(t).where(nachLibrary(libraryId, eq(t.herkunft, 'hochgerechnet')))).map(alsDokument)
    },
    async ersetzeHochrechnung(libraryId, lauf, docs) {
      try {
        return await db.transaction(async (tx) => {
          if (docs.length > 0) {
            await tx.insert(t).values(docs.map((d) => ({
              libraryId: d.libraryId, jobId: d.jobId, schritt: d.schritt, sourceItemId: d.sourceItemId, herkunft: d.herkunft,
              nachtragLauf: d.nachtragLauf ?? null, hochrechnung: d.hochrechnung ?? null, zeit: d.zeit, aufrufe: d.aufrufe,
              createdAt: d.createdAt, updatedAt: d.updatedAt,
            })))
          }
          const aeltere = nachLibrary(libraryId, eq(t.herkunft, 'hochgerechnet'), lt(t.nachtragLauf, lauf))
          const laeufe = await tx.selectDistinct({ lauf: t.nachtragLauf }).from(t).where(aeltere)
          const geloescht = await tx.delete(t).where(aeltere).returning({ id: t.id })
          const ersetzteLaeufe = laeufe.map((l) => l.lauf).filter((l): l is string => typeof l === 'string').sort()
          return { geschrieben: docs.length, ersetzt: geloescht.length, ersetzteLaeufe }
        })
      } catch (error) {
        throw new Error(`Hochrechnung ${lauf}: Schreiben gescheitert (${grund(error)}). Nichts ist geaendert; die Schaetzung des Vorgaengers gilt weiter.`)
      }
    },
  }
}
