-- Welle P5 (ADR 0013/0015, Plan library-lebenszyklus §11.9): Twin-Index und
-- Transkript-Abschnitte. In MongoDB je eine Sammlung je Library
-- (shadow_twins__<id>, transcript_segments__<id>); hier je eine Tabelle mit
-- Spalte library_id. Erzeugt mit pnpm db:generate aus src/lib/db/schema/.
CREATE TABLE "shadow_twins" (
	"library_id" text NOT NULL,
	"source_id" text NOT NULL,
	"source_name" text,
	"parent_id" text,
	"user_email" text,
	"artifacts" jsonb,
	"binary_fragments" jsonb,
	"filesystem_sync" jsonb,
	"composite_sources" text[],
	"check_stand" jsonb,
	"source_content_hash" text,
	"source_size" bigint,
	"source_hashed_at" text,
	"source_frontmatter" jsonb,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "shadow_twins_pk" PRIMARY KEY("library_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "transcript_segments" (
	"library_id" text NOT NULL,
	"source_id" text NOT NULL,
	"target_language" text NOT NULL,
	"job_id" text NOT NULL,
	"llm_model" text,
	"data_language" text,
	"segments" jsonb NOT NULL,
	"translated_chunks" jsonb,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "transcript_segments_pk" PRIMARY KEY("library_id","source_id")
);
--> statement-breakpoint
CREATE INDEX "shadow_twins_parent" ON "shadow_twins" USING btree ("library_id","parent_id");--> statement-breakpoint
CREATE INDEX "shadow_twins_name" ON "shadow_twins" USING btree ("library_id","source_name");--> statement-breakpoint
CREATE INDEX "shadow_twins_inhalt" ON "shadow_twins" USING btree ("library_id","source_content_hash");--> statement-breakpoint
CREATE INDEX "shadow_twins_sammeldatei" ON "shadow_twins" USING gin ("composite_sources");