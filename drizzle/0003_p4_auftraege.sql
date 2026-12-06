-- Welle P4 (ADR 0013/0015, Plan library-lebenszyklus §11.8): Auftraege des Workers.
-- external_jobs: Spalten fuer alles, wonach gefiltert, sortiert oder gesperrt wird;
-- der Rest des Auftrags als JSON in daten. worker_heartbeats: Herzschlag je Prozess.
-- Erzeugt mit pnpm db:generate aus src/lib/db/schema/; nur diese Kopfzeilen von Hand.
CREATE TABLE "external_jobs" (
	"job_id" text PRIMARY KEY NOT NULL,
	"job_type" text NOT NULL,
	"status" text NOT NULL,
	"worker_pool_id" text NOT NULL,
	"worker_id" text,
	"claimed_at" timestamp with time zone,
	"start_lock" jsonb,
	"user_email" text NOT NULL,
	"library_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"daten" jsonb NOT NULL,
	"source_item_id" text GENERATED ALWAYS AS (("daten" #>> '{correlation,source,itemId}')) STORED,
	"source_name" text GENERATED ALWAYS AS (("daten" #>> '{correlation,source,name}')) STORED,
	"result_item_id" text GENERATED ALWAYS AS (("daten" #>> '{result,savedItemId}')) STORED,
	"batch_id" text GENERATED ALWAYS AS (("daten" #>> '{correlation,batchId}')) STORED,
	"batch_name" text GENERATED ALWAYS AS (("daten" #>> '{correlation,batchName}')) STORED
);
--> statement-breakpoint
CREATE TABLE "worker_heartbeats" (
	"worker_id" text PRIMARY KEY NOT NULL,
	"pool" text NOT NULL,
	"pid" integer NOT NULL,
	"host" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "external_jobs_status_pool_updated" ON "external_jobs" USING btree ("status","worker_pool_id","updated_at");--> statement-breakpoint
CREATE INDEX "external_jobs_status_worker" ON "external_jobs" USING btree ("status","worker_id");--> statement-breakpoint
CREATE INDEX "external_jobs_user_updated" ON "external_jobs" USING btree ("user_email","updated_at");--> statement-breakpoint
CREATE INDEX "external_jobs_user_library_source_item" ON "external_jobs" USING btree ("user_email","library_id","source_item_id");--> statement-breakpoint
CREATE INDEX "external_jobs_user_library_source_name" ON "external_jobs" USING btree ("user_email","library_id","source_name");--> statement-breakpoint
CREATE INDEX "external_jobs_user_result_item" ON "external_jobs" USING btree ("user_email","result_item_id");--> statement-breakpoint
CREATE INDEX "worker_heartbeats_last_seen" ON "worker_heartbeats" USING btree ("last_seen");