-- Make document_sessions.timeline_id nullable with ON DELETE SET NULL so that
-- deleting a timeline (after sessions are already errored) does not violate FK.
--> statement-breakpoint
ALTER TABLE "document_sessions" DROP CONSTRAINT "document_sessions_timeline_id_timelines_id_fk";
--> statement-breakpoint
ALTER TABLE "document_sessions" ALTER COLUMN "timeline_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "document_sessions" ADD CONSTRAINT "document_sessions_timeline_id_timelines_id_fk"
  FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
