-- Welle P1 (ADR 0013/0015, Plan library-lebenszyklus §11): Tabellen der
-- Blattdomaenen templates, llm_models und erschliessung_verbrauch (in MongoDB
-- eine Sammlung je Library, hier eine Tabelle mit library_id). Erzeugt mit
-- pnpm db:generate aus src/lib/db/schema/.
CREATE TABLE "erschliessung_verbrauch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"library_id" text NOT NULL,
	"job_id" text NOT NULL,
	"schritt" text NOT NULL,
	"source_item_id" text,
	"herkunft" text NOT NULL,
	"nachtrag_lauf" text,
	"hochrechnung" jsonb,
	"zeit" text NOT NULL,
	"aufrufe" jsonb NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_models" (
	"id" text PRIMARY KEY NOT NULL,
	"model_id" text NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"supported_languages" jsonb NOT NULL,
	"strengths" text NOT NULL,
	"url" text,
	"is_active" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	"probe" jsonb,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"library_id" text NOT NULL,
	"user_email" text NOT NULL,
	"kind" text,
	"metadata" jsonb NOT NULL,
	"systemprompt" text NOT NULL,
	"markdown_body" text NOT NULL,
	"creation" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "erschliessung_verbrauch_eintrag_unique" ON "erschliessung_verbrauch" USING btree ("library_id","job_id","schritt","herkunft");--> statement-breakpoint
CREATE INDEX "erschliessung_verbrauch_zeit" ON "erschliessung_verbrauch" USING btree ("library_id","zeit" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "llm_models_model_id_unique" ON "llm_models" USING btree ("model_id");--> statement-breakpoint
CREATE INDEX "llm_models_active_order" ON "llm_models" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "templates_library_name_unique" ON "templates" USING btree ("library_id","name");--> statement-breakpoint
CREATE INDEX "templates_user" ON "templates" USING btree ("user_email");--> statement-breakpoint
CREATE INDEX "templates_updated_at" ON "templates" USING btree ("updated_at" DESC NULLS LAST);