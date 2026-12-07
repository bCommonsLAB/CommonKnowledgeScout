CREATE TABLE "geraete_schluessel" (
	"kennung" text PRIMARY KEY NOT NULL,
	"user_email" text NOT NULL,
	"geraet_name" text NOT NULL,
	"schluessel_hash" text,
	"code_hash" text,
	"challenge" text,
	"code_gueltig_bis" timestamp with time zone,
	"angelegt_am" timestamp with time zone NOT NULL,
	"zuletzt_benutzt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "geraete_schluessel_user_email" ON "geraete_schluessel" USING btree ("user_email");--> statement-breakpoint
CREATE UNIQUE INDEX "geraete_schluessel_schluessel_hash" ON "geraete_schluessel" USING btree ("schluessel_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "geraete_schluessel_code_hash" ON "geraete_schluessel" USING btree ("code_hash");