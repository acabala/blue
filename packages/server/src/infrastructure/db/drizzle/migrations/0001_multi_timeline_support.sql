CREATE TABLE IF NOT EXISTS "document_group_timelines" (
	"document_group_id" varchar(128) NOT NULL,
	"timeline_id" uuid NOT NULL,
	"channel_name" varchar(255) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_sessions" ADD COLUMN "processed_epochs" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_group_timelines" ADD CONSTRAINT "document_group_timelines_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dgt_group" ON "document_group_timelines" USING btree ("document_group_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dgt_timeline" ON "document_group_timelines" USING btree ("timeline_id");