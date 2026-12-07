-- Welle P6 (ADR 0013/0015, Plan library-lebenszyklus §11.10): Index je Library.
-- In MongoDB eine Sammlung je Library (doc_meta__<id>) mit Meta-Dokumenten,
-- Abschnitten und Kapiteln; hier eine Tabelle mit Spalte library_id. Vektor ohne
-- feste Dimension (pgvector). Erzeugt mit pnpm db:generate aus src/lib/db/schema/.
CREATE TABLE "index_dokumente" (
	"library_id" text NOT NULL,
	"id" text NOT NULL,
	"kind" text NOT NULL,
	"file_id" text NOT NULL,
	"daten" jsonb NOT NULL,
	"embedding" vector,
	"dimension" integer,
	CONSTRAINT "index_dokumente_pk" PRIMARY KEY("library_id","id")
);
--> statement-breakpoint
CREATE INDEX "index_dokumente_art" ON "index_dokumente" USING btree ("library_id","kind");--> statement-breakpoint
CREATE INDEX "index_dokumente_datei" ON "index_dokumente" USING btree ("library_id","file_id");