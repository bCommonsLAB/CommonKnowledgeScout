/**
 * @fileoverview Tabellen `source_user_states` (Sterne) und `source_comments` (Welle P3).
 *
 * In MongoDB je eine feste Sammlung mit Feld `libraryId`; hier je eine Tabelle
 * mit Spalte `library_id`. Personen stehen als E-Mail in einer Spalte (Zielbild
 * Betriebsarten §11, Leitplanke 3): Die Web-Instanz hat viele, der Desktop eine.
 *
 * Die Galerie-Abfrage verbindet beide Tabellen mit dem Index (`favoriteCount`,
 * `commentCount`, Sortierung nach Sternen, ADR 0012). Diese Abfrage startet am
 * Index und kommt mit P6; die Indizes hier sind dafuer schon angelegt.
 */
import { index, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

const zeit = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const sourceUserStates = pgTable(
  'source_user_states',
  {
    libraryId: text('library_id').notNull(),
    fileId: text('file_id').notNull(),
    /** Normalisierte E-Mail der Person. */
    userEmail: text('user_email').notNull(),
    /** `favorite` oder `not_important`. */
    state: text('state').notNull(),
    /** Anzeigename zur Schreibzeit; fehlt bei alten Eintraegen. */
    userDisplayName: text('user_display_name'),
    createdAt: zeit('created_at').notNull(),
    updatedAt: zeit('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ name: 'source_user_states_pk', columns: [t.libraryId, t.fileId, t.userEmail] }),
    index('source_user_states_file_state').on(t.libraryId, t.fileId, t.state),
    index('source_user_states_user_state').on(t.libraryId, t.userEmail, t.state),
  ],
)

export const sourceComments = pgTable(
  'source_comments',
  {
    /** 24 Hex-Zeichen wie eine ObjectId in MongoDB. */
    id: text('id').primaryKey(),
    libraryId: text('library_id').notNull(),
    fileId: text('file_id').notNull(),
    authorEmail: text('author_email').notNull(),
    body: text('body').notNull(),
    /** Fruehere Fassungen, neueste zuerst (`SourceCommentRevision[]`, Zeit als ISO-Text). */
    revisions: jsonb('revisions').notNull(),
    createdAt: zeit('created_at').notNull(),
    editedAt: zeit('edited_at'),
    deletedAt: zeit('deleted_at'),
    deletedBy: text('deleted_by'),
  },
  (t) => [
    index('source_comments_file_created').on(t.libraryId, t.fileId, t.createdAt),
    index('source_comments_author_created').on(t.libraryId, t.authorEmail, t.createdAt),
  ],
)
