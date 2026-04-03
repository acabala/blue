CREATE TABLE IF NOT EXISTS "document_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_group_id" varchar(128) NOT NULL,
	"channel_name" varchar(255) NOT NULL,
	"timeline_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"source_document" text NOT NULL,
	"current_state" jsonb NOT NULL,
	"current_epoch" bigint DEFAULT 0 NOT NULL,
	"lock_version" bigint DEFAULT 0 NOT NULL,
	"status" varchar(32) DEFAULT 'initialized' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "session_processing_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"epoch" bigint NOT NULL,
	"entry_id" uuid,
	"state_before" jsonb NOT NULL,
	"state_after" jsonb NOT NULL,
	"triggered_events" jsonb,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "timeline_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"timeline_id" uuid NOT NULL,
	"sequence_number" bigint NOT NULL,
	"entry_data" jsonb NOT NULL,
	"blue_id" varchar(128),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "timelines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_sessions" ADD CONSTRAINT "document_sessions_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_sessions" ADD CONSTRAINT "document_sessions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "session_processing_log" ADD CONSTRAINT "session_processing_log_session_id_document_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."document_sessions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "session_processing_log" ADD CONSTRAINT "session_processing_log_entry_id_timeline_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."timeline_entries"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "timeline_entries" ADD CONSTRAINT "timeline_entries_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "timelines" ADD CONSTRAINT "timelines_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sessions_group" ON "document_sessions" USING btree ("document_group_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sessions_timeline" ON "document_sessions" USING btree ("timeline_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sessions_status" ON "document_sessions" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_processing_log_session_epoch" ON "session_processing_log" USING btree ("session_id","epoch");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_processing_log_session" ON "session_processing_log" USING btree ("session_id","epoch");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_entries_timeline_seq" ON "timeline_entries" USING btree ("timeline_id","sequence_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_entries_timeline_seq" ON "timeline_entries" USING btree ("timeline_id","sequence_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_timelines_owner" ON "timelines" USING btree ("owner_id");