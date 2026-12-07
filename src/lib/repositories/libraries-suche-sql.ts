/**
 * @fileoverview Domaene `libraries` in PostgreSQL/PGlite (Welle P2): Abfragen
 * ueber alle Konten. Schnittstelle in `libraries-speicher.ts`.
 *
 * Die Bedingungen der MongoDB-Pipelines als JSON-Pfade auf `daten`:
 * Gleichheit mit `@>` (passt wie in MongoDB auch auf eine Liste, die den Wert
 * enthaelt), „fehlt“ als SQL-NULL des Pfads; der Veroeffentlichungs-Slug als
 * Text, damit der Index greift. Mehrere Treffer kommen nach
 * Besitzer und Stelle (MongoDB: natuerliche Reihenfolge).
 */

import 'server-only'
import { and, asc, ne, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { libraries } from '@/lib/db/schema'
import type { Library } from '@/types/library'
import type { LibrarySuche, LibrarySucheSpeicher } from './libraries-speicher'

/** JSON-Pfad als SQL-Literal; nur feste Pfade aus diesem Modul, nie Eingaben. */
const pfadLiteral = (pfad: string) => sql.raw(`'{${pfad}}'`)

/** Wert unter dem Pfad (z. B. `config,publicPublishing,isPublic`) enthaelt `wert` — Gleichheit wie in MongoDB. */
function enthaelt(pfad: string, wert: string | boolean): SQL {
  return sql`(${libraries.daten} #> ${pfadLiteral(pfad)}) @> ${JSON.stringify(wert)}::jsonb`
}

const PP = 'config,publicPublishing'
const istOeffentlich = enthaelt(`${PP},isPublic`, true)
/** Veroeffentlichungs-Slug als Text; derselbe Ausdruck wie der Index `libraries_slug_name`. */
const slugText = sql`(${libraries.daten} #>> ${pfadLiteral(`${PP},slugName`)})`
const slugName = (slug: string) => sql`${slugText} = ${slug}`

function bedingung(suche: LibrarySuche): SQL | undefined {
  switch (suche.nach) {
    case 'id':
      return sql`${libraries.id} = ${suche.libraryId}`
    case 'oeffentlich-id':
      return and(sql`${libraries.id} = ${suche.libraryId}`, istOeffentlich)
    case 'oeffentlich-slug':
      return and(istOeffentlich, slugName(suche.slugName))
    case 'veroeffentlichungs-slug':
      return slugName(suche.slugName)
    default: {
      const unbekannt: never = suche
      throw new Error(`Unbekannte Library-Suche: ${JSON.stringify(unbekannt)}`)
    }
  }
}

const reihenfolge = [asc(libraries.ownerEmail), asc(libraries.position)]

export function sqlLibrarySuche(db: Datenbank): LibrarySucheSpeicher {
  return {
    async oeffentlicheLibraries() {
      const aufStartseite = sql`(${enthaelt(`${PP},showOnHomepage`, true)} OR ${libraries.daten} #> ${pfadLiteral(`${PP},showOnHomepage`)} IS NULL)`
      const mitSlug = sql`coalesce(${slugText}, '') <> ''`
      const zeilen = await db.selectDistinctOn([libraries.id], { daten: libraries.daten }).from(libraries)
        .where(and(istOeffentlich, aufStartseite, mitSlug))
        .orderBy(asc(libraries.id), ...reihenfolge)
      return zeilen.map((z) => z.daten as Library)
    },
    async ersteLibrary(suche) {
      const [z] = await db.select({ daten: libraries.daten }).from(libraries)
        .where(bedingung(suche)).orderBy(...reihenfolge).limit(1)
      return z ? (z.daten as Library) : null
    },
    async slugBelegung(slug) {
      const zeilen = await db.select({ id: libraries.id, label: sql<string | null>`${libraries.daten} ->> 'label'` })
        .from(libraries)
        .where(sql`(${enthaelt('config,adresse,slug', slug)} OR ${enthaelt('config,adresse,frueher', slug)} OR ${slugName(slug)})`)
        .orderBy(...reihenfolge)
      // Wie `$project` in MongoDB: ein fehlendes Label faellt weg.
      return zeilen.map((z) => (z.label === null ? { id: z.id } : { id: z.id, label: z.label }) as { id: string; label: string })
    },
    async oeffentlicherSlugVergeben(slug, ohneLibraryId) {
      const [z] = await db.select({ id: libraries.id }).from(libraries)
        .where(and(istOeffentlich, slugName(slug), ohneLibraryId ? ne(libraries.id, ohneLibraryId) : undefined))
        .limit(1)
      return z !== undefined
    },
  }
}
