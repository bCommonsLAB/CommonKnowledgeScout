/**
 * @fileoverview Domaene `libraries` in PostgreSQL/PGlite (Welle P2), Konto-Zugriffe.
 * Schnittstelle in `libraries-speicher.ts`, Tabellen in `src/lib/db/schema/libraries.ts`.
 *
 * Ein Konto ist eine Zeile in `library_accounts`, jede Library eine Zeile in
 * `libraries` (Besitzer `owner_email`, Stelle `position`, Inhalt `daten`).
 * Schreiben ersetzt die Libraries eines Kontos in einer Transaktion.
 *
 * Gewollte Abweichung: Eine E-Mail hat hoechstens ein Konto (Primaerschluessel);
 * MongoDB erzwingt das nicht, der Dienst legt aber nur an, wenn keins existiert.
 */

import 'server-only'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { libraries, libraryAccounts } from '@/lib/db/schema'
import type { Library } from '@/types/library'
import type { LibraryKontenSpeicher, UserLibraries } from './libraries-speicher'

type KontoZeile = typeof libraryAccounts.$inferSelect
type Transaktion = Parameters<Parameters<Datenbank['transaction']>[0]>[0]

function zeilenFuer(ownerEmail: string, libs: Library[]): Array<typeof libraries.$inferInsert> {
  return libs.map((lib, position) => ({ ownerEmail, position, id: lib.id, daten: lib }))
}

async function schreibeLibraries(tx: Transaktion, ownerEmail: string, libs: Library[]): Promise<void> {
  await tx.delete(libraries).where(eq(libraries.ownerEmail, ownerEmail))
  if (libs.length > 0) await tx.insert(libraries).values(zeilenFuer(ownerEmail, libs))
}

/** Gleiche E-Mail ohne Ruecksicht auf Gross-/Kleinschreibung (wie der Regex `^…$`/i in MongoDB). */
function ohneGrossKlein(email: string) {
  return sql`lower(${libraryAccounts.email}) = lower(${email})`
}

export function sqlLibraryKonten(db: Datenbank): LibraryKontenSpeicher {
  async function mitLibraries(konten: KontoZeile[]): Promise<UserLibraries[]> {
    if (konten.length === 0) return []
    const zeilen = await db.select().from(libraries)
      .where(inArray(libraries.ownerEmail, konten.map((k) => k.email)))
      .orderBy(asc(libraries.ownerEmail), asc(libraries.position))
    return konten.map((k) => ({
      email: k.email, name: k.name, lastUpdated: k.lastUpdated,
      libraries: zeilen.filter((z) => z.ownerEmail === k.email).map((z) => z.daten as Library),
    }))
  }

  async function konten(email: string): Promise<KontoZeile[]> {
    const exakt = await db.select().from(libraryAccounts).where(eq(libraryAccounts.email, email))
    if (exakt.length > 0) return exakt
    return db.select().from(libraryAccounts).where(ohneGrossKlein(email)).orderBy(asc(libraryAccounts.email))
  }

  return {
    async kontenZurEmail(normalizedEmail) {
      return mitLibraries(await konten(normalizedEmail))
    },
    async kontoZurEmail(normalizedEmail) {
      const [erstes] = await konten(normalizedEmail)
      return erstes ? (await mitLibraries([erstes]))[0] : null
    },
    async kontoAendern(storedEmail, { libraries: libs, name, lastUpdated }) {
      return db.transaction(async (tx) => {
        const geaendert = await tx.update(libraryAccounts).set({ name, lastUpdated })
          .where(eq(libraryAccounts.email, storedEmail)).returning({ email: libraryAccounts.email })
        // Wie `acknowledged` in MongoDB: ohne passendes Konto aendert sich nichts.
        if (geaendert.length === 0) return true
        await schreibeLibraries(tx, storedEmail, libs)
        return true
      })
    },
    async kontoAnlegen({ email, name, libraries: libs, lastUpdated }) {
      return db.transaction(async (tx) => {
        await tx.insert(libraryAccounts).values({ email, name, lastUpdated })
        await schreibeLibraries(tx, email, libs)
        return true
      })
    },
    async favoritenSetzen(normalizedEmail, libraryId, favorites) {
      return db.transaction(async (tx) => {
        const imKonto = and(eq(libraries.ownerEmail, normalizedEmail), eq(libraries.id, libraryId))
        const [erste] = await tx.select({ position: libraries.position }).from(libraries)
          .where(imKonto).orderBy(asc(libraries.position)).limit(1)
        if (!erste) return false
        await tx.update(libraries)
          .set({ daten: sql`jsonb_set(${libraries.daten}, '{favorites}', ${JSON.stringify(favorites)}::jsonb)` })
          .where(and(eq(libraries.ownerEmail, normalizedEmail), eq(libraries.position, erste.position)))
        await tx.update(libraryAccounts).set({ lastUpdated: new Date() }).where(eq(libraryAccounts.email, normalizedEmail))
        return true
      })
    },
    async besitzerZurLibrary(libraryId) {
      const [z] = await db.select({ ownerEmail: libraries.ownerEmail }).from(libraries)
        .where(eq(libraries.id, libraryId)).orderBy(asc(libraries.ownerEmail), asc(libraries.position)).limit(1)
      const email = z ? z.ownerEmail.trim() : ''
      return email || null
    },
  }
}
