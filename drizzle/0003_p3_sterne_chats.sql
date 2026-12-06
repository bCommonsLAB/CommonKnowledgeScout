-- Welle P3 (ADR 0013/0015, Plan library-lebenszyklus §11.7): Sterne, Kommentare,
-- Chats, Fragen-Log, Story-Perspektiven, Erfassungs-Assistent. In MongoDB je eine
-- feste Sammlung; hier je eine Tabelle, Library als Spalte library_id, Personen
-- als E-Mail-Spalte. Erzeugt mit pnpm db:generate aus src/lib/db/schema/.
CREATE TABLE "chats" (
	"chat_id" text PRIMARY KEY NOT NULL,
	"library_id" text NOT NULL,
	"user_email" text,
	"session_id" text,
	"title" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "queries" (
	"query_id" text PRIMARY KEY NOT NULL,
	"library_id" text NOT NULL,
	"user_email" text,
	"session_id" text,
	"chat_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"question" text NOT NULL,
	"cache_hash" text,
	"cache_invalidated_at" timestamp with time zone,
	"daten" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"library_id" text NOT NULL,
	"file_id" text NOT NULL,
	"author_email" text NOT NULL,
	"body" text NOT NULL,
	"revisions" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_by" text
);
--> statement-breakpoint
CREATE TABLE "source_user_states" (
	"library_id" text NOT NULL,
	"file_id" text NOT NULL,
	"user_email" text NOT NULL,
	"state" text NOT NULL,
	"user_display_name" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "source_user_states_pk" PRIMARY KEY("library_id","file_id","user_email")
);
--> statement-breakpoint
CREATE TABLE "user_story_perspektiven" (
	"user_email" text PRIMARY KEY NOT NULL,
	"perspektive" jsonb NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wizard_sessions" (
	"session_id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"session_id_anon" text,
	"template_id" text NOT NULL,
	"library_id" text NOT NULL,
	"status" text NOT NULL,
	"job_ids" text[] NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"daten" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "chats_library_user_created" ON "chats" USING btree ("library_id","user_email","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "chats_library_session_created" ON "chats" USING btree ("library_id","session_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queries_library_created" ON "queries" USING btree ("library_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queries_user_created" ON "queries" USING btree ("user_email","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queries_session_created" ON "queries" USING btree ("session_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queries_chat_created" ON "queries" USING btree ("chat_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queries_cache_hash" ON "queries" USING btree ("cache_hash","library_id");--> statement-breakpoint
CREATE INDEX "source_comments_file_created" ON "source_comments" USING btree ("library_id","file_id","created_at");--> statement-breakpoint
CREATE INDEX "source_comments_author_created" ON "source_comments" USING btree ("library_id","author_email","created_at");--> statement-breakpoint
CREATE INDEX "source_user_states_file_state" ON "source_user_states" USING btree ("library_id","file_id","state");--> statement-breakpoint
CREATE INDEX "source_user_states_user_state" ON "source_user_states" USING btree ("library_id","user_email","state");--> statement-breakpoint
CREATE INDEX "wizard_sessions_user_started" ON "wizard_sessions" USING btree ("user_id","template_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wizard_sessions_anon_started" ON "wizard_sessions" USING btree ("session_id_anon","template_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wizard_sessions_job_ids" ON "wizard_sessions" USING gin ("job_ids");