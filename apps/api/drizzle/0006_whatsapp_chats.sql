CREATE TYPE "public"."chat_direction" AS ENUM('IN', 'OUT');--> statement-breakpoint
CREATE TYPE "public"."chat_message_status" AS ENUM('WAITING', 'FILED', 'IGNORED', 'HELD', 'SENDING', 'SENT', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."hold_reason" AS ENUM('AUTO_OFF', 'POSSIBLE_ATTACK', 'ASKED_ENOUGH', 'REVEALS_DATA', 'TOO_OLD', 'DAILY_LIMIT');--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chat_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"chat_id" bigint NOT NULL,
	"direction" "chat_direction" NOT NULL,
	"status" "chat_message_status" NOT NULL,
	"external_id" text,
	"text" text,
	"quoted_id" text,
	"file_key" text,
	"file_name" text,
	"file_mime" text,
	"file_sha256" text,
	"file_size" bigint,
	"inbound_message_id" bigint,
	"asks_message_id" bigint,
	"ask_number" integer,
	"hold_reason" "hold_reason",
	"sent_by" bigint,
	"error" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_held_has_reason" CHECK ("chat_messages"."status" <> 'HELD' or "chat_messages"."hold_reason" is not null)
);
--> statement-breakpoint
CREATE TABLE "chat_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"auto_ask" boolean DEFAULT true NOT NULL,
	CONSTRAINT "chat_settings_one_row" CHECK ("chat_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "chats" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"address" text NOT NULL,
	"phone" text,
	"name" text,
	"auto_ask" boolean DEFAULT true NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chats_address_unique" UNIQUE("address")
);
--> statement-breakpoint
ALTER TABLE "draft_records" DROP CONSTRAINT "draft_records_decision_has_reviewer";--> statement-breakpoint
ALTER TABLE "draft_records" ADD COLUMN "superseded_by" bigint;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_chat_id_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_inbound_message_id_inbound_messages_id_fk" FOREIGN KEY ("inbound_message_id") REFERENCES "public"."inbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_asks_message_id_inbound_messages_id_fk" FOREIGN KEY ("asks_message_id") REFERENCES "public"."inbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_sent_by_staff_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_messages_external_idx" ON "chat_messages" USING btree ("chat_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_messages_asks_idx" ON "chat_messages" USING btree ("asks_message_id") WHERE "chat_messages"."asks_message_id" is not null;--> statement-breakpoint
CREATE INDEX "chat_messages_chat_idx" ON "chat_messages" USING btree ("chat_id","sent_at");--> statement-breakpoint
CREATE INDEX "chat_messages_sent_by_idx" ON "chat_messages" USING btree ("sent_by");--> statement-breakpoint
CREATE INDEX "chat_messages_inbound_idx" ON "chat_messages" USING btree ("inbound_message_id");--> statement-breakpoint
CREATE INDEX "chat_messages_waiting_idx" ON "chat_messages" USING btree ("chat_id") WHERE "chat_messages"."status" = 'WAITING';--> statement-breakpoint
CREATE INDEX "chats_last_message_idx" ON "chats" USING btree ("last_message_at");--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_superseded_by_draft_records_id_fk" FOREIGN KEY ("superseded_by") REFERENCES "public"."draft_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "draft_records_superseded_by_idx" ON "draft_records" USING btree ("superseded_by");--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_decision_has_reviewer" CHECK ("draft_records"."status" not in ('APPROVED', 'REJECTED') or ("draft_records"."reviewed_by" is not null and "draft_records"."reviewed_at" is not null)
        or ("draft_records"."status" = 'REJECTED' and "draft_records"."superseded_by" is not null));