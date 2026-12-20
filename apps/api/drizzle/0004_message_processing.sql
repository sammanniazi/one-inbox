CREATE TYPE "public"."processing_status" AS ENUM('QUEUED', 'PROCESSING', 'DRAFTED', 'NO_ACTION', 'FAILED');--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "parent_id" bigint;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "extracted_text" text;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "status" "processing_status" DEFAULT 'QUEUED' NOT NULL;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "flags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "agent_note" text;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "usage" jsonb;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_parent_id_inbound_messages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."inbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbound_messages_parent_idx" ON "inbound_messages" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "inbound_messages_status_idx" ON "inbound_messages" USING btree ("status");