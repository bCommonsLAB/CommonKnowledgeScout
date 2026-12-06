/**
 * @fileoverview Tabellen `user_story_perspektiven` und `wizard_sessions` (Welle P3).
 *
 * `user_story_perspektiven`: eine Story-Perspektive je Person (E-Mail),
 * library-uebergreifend; die Perspektive selbst (`ProfilPerspektiveDto`) als
 * JSON, der Zeitstempel als ISO-Text wie in MongoDB.
 *
 * `wizard_sessions`: Zwischenstand eines Durchlaufs des Erfassungs-Assistenten
 * (ohne E-Mail und ohne Klartext-Inhalte, DSGVO). Gesucht wird nach Sitzung,
 * Person (`user_id` bzw. `session_id_anon`) und Job; Ereignisse, Fehler und
 * Endstand liegen als JSON in `daten`. Der Wartekorb (`wizard_submissions`)
 * bleibt auf MongoDB (Plan library-lebenszyklus §11.2).
 */
import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

const zeit = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const userStoryPerspektiven = pgTable('user_story_perspektiven', {
  userEmail: text('user_email').primaryKey(),
  perspektive: jsonb('perspektive').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const wizardSessions = pgTable(
  'wizard_sessions',
  {
    sessionId: text('session_id').primaryKey(),
    userId: text('user_id'),
    sessionIdAnon: text('session_id_anon'),
    templateId: text('template_id').notNull(),
    libraryId: text('library_id').notNull(),
    status: text('status').notNull(),
    /** Jobs des Durchlaufs, je einmal (wie `$addToSet`). */
    jobIds: text('job_ids').array().notNull(),
    startedAt: zeit('started_at').notNull(),
    lastActivityAt: zeit('last_activity_at').notNull(),
    completedAt: zeit('completed_at'),
    /** Uebrige Felder der `WizardSession` (Typ, Schritte, Ereignisse, Fehler, Endstand). */
    daten: jsonb('daten').notNull(),
  },
  (t) => [
    index('wizard_sessions_user_started').on(t.userId, t.templateId, t.startedAt.desc()),
    index('wizard_sessions_anon_started').on(t.sessionIdAnon, t.templateId, t.startedAt.desc()),
    index('wizard_sessions_job_ids').using('gin', t.jobIds),
  ],
)
