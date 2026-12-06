/**
 * @fileoverview Tabellen `library_accounts` und `libraries` (Welle P2).
 *
 * In MongoDB liegt je Konto ein Dokument `{ email, name, libraries: Library[],
 * lastUpdated }`. Hier ist das Konto eine Zeile in `library_accounts` und jede
 * Library eine Zeile in `libraries`, mit der E-Mail des Kontos als Besitzer
 * (`owner_email`) und ihrer Stelle im Array (`position`). Die Library selbst
 * steht unveraendert als JSON in `daten`; gesucht wird ueber `id` und ueber
 * Pfade in `daten` (Slug, Veroeffentlichung).
 *
 * Ein Schema fuer beide Faelle (Zielbild Betriebsarten §11, Leitplanke 3):
 * Die Web-Instanz hat viele Konten, der Desktop eines.
 */
import { sql } from 'drizzle-orm'
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

export const libraryAccounts = pgTable(
  'library_accounts',
  {
    /** E-Mail des Kontos, so gespeichert, wie sie angelegt wurde. */
    email: text('email').primaryKey(),
    name: text('name').notNull(),
    lastUpdated: timestamp('last_updated', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [index('library_accounts_email_lower').on(sql`lower(${t.email})`)],
)

export const libraries = pgTable(
  'libraries',
  {
    /** Besitzer der Library: E-Mail des Kontos (`library_accounts.email`). */
    ownerEmail: text('owner_email')
      .notNull()
      .references(() => libraryAccounts.email, { onDelete: 'cascade', onUpdate: 'cascade' }),
    /** Stelle im Array `libraries` des Kontos (ab 0). */
    position: integer('position').notNull(),
    /** Kennung der Library (`Library.id`); in MongoDB nicht eindeutig erzwungen. */
    id: text('id').notNull(),
    /** Die ganze Library (`Library`) wie im MongoDB-Dokument. */
    daten: jsonb('daten').notNull(),
  },
  (t) => [
    primaryKey({ name: 'libraries_owner_position_pk', columns: [t.ownerEmail, t.position] }),
    index('libraries_id').on(t.id),
    index('libraries_slug_name').on(sql`(${t.daten} #>> '{config,publicPublishing,slugName}')`),
  ],
)
