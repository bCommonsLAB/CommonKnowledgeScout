CREATE TABLE "doc_chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"library_id" text NOT NULL,
	"file_id" text NOT NULL,
	"kind" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"text" text NOT NULL,
	"heading_context" text,
	"embedding" halfvec,
	"doc_meta_json" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "doc_chunks_1024" (
	"id" text PRIMARY KEY NOT NULL,
	"library_id" text NOT NULL,
	"file_id" text NOT NULL,
	"kind" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"text" text NOT NULL,
	"embedding" vector(1024),
	"doc_meta_json" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "doc_chunks_lib_file" ON "doc_chunks" USING btree ("library_id","file_id");--> statement-breakpoint
CREATE INDEX "doc_chunks_gin" ON "doc_chunks" USING gin ("library_id","doc_meta_json");--> statement-breakpoint
CREATE INDEX "doc_chunks_emb_lib_probe" ON "doc_chunks" USING hnsw (("embedding"::halfvec(2048)) halfvec_cosine_ops) WHERE library_id = 'lib-probe';--> statement-breakpoint
CREATE INDEX "doc_chunks_1024_gin" ON "doc_chunks_1024" USING gin ("library_id","doc_meta_json");--> statement-breakpoint
CREATE INDEX "doc_chunks_1024_emb" ON "doc_chunks_1024" USING hnsw ("embedding" vector_cosine_ops);