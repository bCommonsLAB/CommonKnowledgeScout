/**
 * @fileoverview Tabellen `chats` und `queries` (Welle P3).
 *
 * `chats` ist flach wie das MongoDB-Dokument. Bei `queries` (Fragen-Log und
 * Antwort-Cache, Contract chat-contracts §5) stehen die Felder, nach denen
 * gesucht, sortiert oder verworfen wird, in Spalten; der Rest des `QueryLog`
 * (Antwort, Quellen, Schritte, Verbrauch, `cacheParams` …) liegt als JSON in
 * `daten`. Personen sind E-Mail (`user_email`) oder anonyme Sitzung
 * (`session_id`), wie in MongoDB.
 */
import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

const zeit = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const chats = pgTable(
  'chats',
  {
    chatId: text('chat_id').primaryKey(),
    libraryId: text('library_id').notNull(),
    userEmail: text('user_email'),
    sessionId: text('session_id'),
    title: text('title').notNull(),
    createdAt: zeit('created_at').notNull(),
    updatedAt: zeit('updated_at').notNull(),
  },
  (t) => [
    index('chats_library_user_created').on(t.libraryId, t.userEmail, t.createdAt.desc()),
    index('chats_library_session_created').on(t.libraryId, t.sessionId, t.createdAt.desc()),
  ],
)

export const queries = pgTable(
  'queries',
  {
    queryId: text('query_id').primaryKey(),
    libraryId: text('library_id').notNull(),
    userEmail: text('user_email'),
    sessionId: text('session_id'),
    chatId: text('chat_id'),
    createdAt: zeit('created_at').notNull(),
    status: text('status').notNull(),
    question: text('question').notNull(),
    cacheHash: text('cache_hash'),
    /** Verworfen in der Verwaltungssicht: kein Cache-Treffer mehr. */
    cacheInvalidatedAt: zeit('cache_invalidated_at'),
    /** Alle uebrigen Felder des `QueryLog`. */
    daten: jsonb('daten').notNull(),
  },
  (t) => [
    index('queries_library_created').on(t.libraryId, t.createdAt.desc()),
    index('queries_user_created').on(t.userEmail, t.createdAt.desc()),
    index('queries_session_created').on(t.sessionId, t.createdAt.desc()),
    index('queries_chat_created').on(t.chatId, t.createdAt.desc()),
    index('queries_cache_hash').on(t.cacheHash, t.libraryId),
  ],
)
