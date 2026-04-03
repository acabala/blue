DROP INDEX IF EXISTS "idx_dgt_timeline";--> statement-breakpoint
ALTER TABLE "document_group_timelines" ADD CONSTRAINT "document_group_timelines_document_group_id_timeline_id_pk" PRIMARY KEY("document_group_id","timeline_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dgt_timeline" ON "document_group_timelines" USING btree ("timeline_id","document_group_id");