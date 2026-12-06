/**
 * @fileoverview Tabelle `templates` (Welle P1): Index der Vorlagen-Dateien.
 *
 * Die Datei im Library-Ordner ist maszgeblich (templates-contracts §6, ADR 0015);
 * die Tabelle ist ihr Index. Spalten wie `TemplateDocument`; die Kennung `id`
 * ist `<libraryId>:<name>` (Altbestand: nur `<name>`).
 */
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const templates = pgTable(
  'templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    libraryId: text('library_id').notNull(),
    /** E-Mail des Besitzers (in MongoDB `user`). */
    userEmail: text('user_email').notNull(),
    /** `schema` oder `wizard`; NULL = Bestand ohne Angabe, zaehlt als `schema`. */
    kind: text('kind'),
    metadata: jsonb('metadata').notNull(),
    systemprompt: text('systemprompt').notNull(),
    markdownBody: text('markdown_body').notNull(),
    creation: jsonb('creation'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
    version: integer('version').notNull(),
  },
  (t) => [
    uniqueIndex('templates_library_name_unique').on(t.libraryId, t.name),
    index('templates_user').on(t.userEmail),
    index('templates_updated_at').on(t.updatedAt.desc()),
  ],
)
