-- Welle P2 (ADR 0013/0015, Plan library-lebenszyklus §11): Library-Konfiguration.
-- In MongoDB ein Dokument je Konto mit dem Array libraries; hier eine Zeile je
-- Konto (library_accounts) und eine je Library (libraries, Besitzer owner_email).
-- Erzeugt mit pnpm db:generate aus src/lib/db/schema/.
CREATE TABLE "libraries" (
	"owner_email" text NOT NULL,
	"position" integer NOT NULL,
	"id" text NOT NULL,
	"daten" jsonb NOT NULL,
	CONSTRAINT "libraries_owner_position_pk" PRIMARY KEY("owner_email","position")
);
--> statement-breakpoint
CREATE TABLE "library_accounts" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"last_updated" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "libraries" ADD CONSTRAINT "libraries_owner_email_library_accounts_email_fk" FOREIGN KEY ("owner_email") REFERENCES "public"."library_accounts"("email") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "libraries_id" ON "libraries" USING btree ("id");--> statement-breakpoint
CREATE INDEX "libraries_slug_name" ON "libraries" USING btree (("daten" #>> '{config,publicPublishing,slugName}'));--> statement-breakpoint
CREATE INDEX "library_accounts_email_lower" ON "library_accounts" USING btree (lower("email"));