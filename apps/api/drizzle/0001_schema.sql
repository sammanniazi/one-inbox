CREATE TYPE "public"."customer_kind" AS ENUM('LEAD', 'CUSTOMER');--> statement-breakpoint
CREATE TYPE "public"."department" AS ENUM('SALES', 'FINANCE', 'RECOVERY', 'CUSTOMER_SERVICE', 'MARKETING_LEADS', 'FILE_TRANSFER_POSSESSION');--> statement-breakpoint
CREATE TYPE "public"."message_channel" AS ENUM('TEXT', 'VOICE', 'IMAGE', 'SMS', 'EMAIL');--> statement-breakpoint
CREATE TYPE "public"."payment_kind" AS ENUM('TOKEN', 'DOWN_PAYMENT', 'INSTALLMENT', 'LATE_FEE');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'bank_transfer', 'cheque', 'online');--> statement-breakpoint
CREATE TYPE "public"."plot_status" AS ENUM('AVAILABLE', 'BOOKED', 'SOLD');--> statement-breakpoint
CREATE TYPE "public"."record_status" AS ENUM('NEEDS_INFO', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."staff_role" AS ENUM('STAFF', 'ADMIN');--> statement-breakpoint
CREATE TABLE "staff_users" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "staff_users_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "staff_role" NOT NULL,
	"department" "department",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_users_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_users_department_matches_role" CHECK (("staff_users"."role" = 'ADMIN') = ("staff_users"."department" is null))
);
--> statement-breakpoint
CREATE TABLE "blocks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "blocks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "blocks_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "customers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" "customer_kind" DEFAULT 'LEAD' NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_phone_unique" UNIQUE("phone"),
	CONSTRAINT "customers_phone_format" CHECK ("customers"."phone" ~ '^03[0-9]{2}-[0-9]{7}$')
);
--> statement-breakpoint
CREATE TABLE "dealers" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dealers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"agency_name" text NOT NULL,
	"agent_name" text NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dealers_agency_name_unique" UNIQUE("agency_name"),
	CONSTRAINT "dealers_phone_format" CHECK ("dealers"."phone" ~ '^03[0-9]{2}-[0-9]{7}$')
);
--> statement-breakpoint
CREATE TABLE "owners" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "owners_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"membership_no" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owners_membership_no_unique" UNIQUE("membership_no"),
	CONSTRAINT "owners_phone_format" CHECK ("owners"."phone" ~ '^03[0-9]{2}-[0-9]{7}$')
);
--> statement-breakpoint
CREATE TABLE "plots" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "plots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"block_id" bigint NOT NULL,
	"size_marla" numeric NOT NULL,
	"price_pkr" bigint NOT NULL,
	"status" "plot_status" DEFAULT 'AVAILABLE' NOT NULL,
	"owner_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plots_code_unique" UNIQUE("code"),
	CONSTRAINT "plots_positive_values" CHECK ("plots"."size_marla" > 0 and "plots"."price_pkr" > 0)
);
--> statement-breakpoint
CREATE TABLE "installment_plans" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "installment_plans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"plot_id" bigint NOT NULL,
	"owner_id" bigint NOT NULL,
	"total_pkr" bigint NOT NULL,
	"down_payment_pkr" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installment_plans_plot_owner_key" UNIQUE("plot_id","owner_id")
);
--> statement-breakpoint
CREATE TABLE "installments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "installments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"plan_id" bigint NOT NULL,
	"seq" integer NOT NULL,
	"due_date" date NOT NULL,
	"amount_pkr" bigint NOT NULL,
	"late_fee_pkr" bigint DEFAULT 0 NOT NULL,
	"late_fee_charged_on" date,
	CONSTRAINT "installments_plan_seq_key" UNIQUE("plan_id","seq"),
	CONSTRAINT "installments_valid_amounts" CHECK ("installments"."amount_pkr" > 0 and "installments"."late_fee_pkr" >= 0),
	CONSTRAINT "installments_late_fee_has_date" CHECK (("installments"."late_fee_pkr" > 0) = ("installments"."late_fee_charged_on" is not null))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"receipt_no" text NOT NULL,
	"plot_id" bigint NOT NULL,
	"installment_id" bigint,
	"kind" "payment_kind" NOT NULL,
	"amount_pkr" bigint NOT NULL,
	"paid_on" date NOT NULL,
	"method" "payment_method" NOT NULL,
	"bank" text,
	"reference_no" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_receipt_no_unique" UNIQUE("receipt_no"),
	CONSTRAINT "payments_positive_amount" CHECK ("payments"."amount_pkr" > 0)
);
--> statement-breakpoint
CREATE TABLE "approved_records" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "approved_records_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"draft_id" bigint NOT NULL,
	"department" "department" NOT NULL,
	"fields" jsonb NOT NULL,
	"approved_by" bigint NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approved_records_draft_id_unique" UNIQUE("draft_id")
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "attachments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"message_id" bigint NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachments_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "draft_records" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "draft_records_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"message_id" bigint NOT NULL,
	"department" "department" NOT NULL,
	"status" "record_status" DEFAULT 'PENDING_REVIEW' NOT NULL,
	"summary" text,
	"fields" jsonb NOT NULL,
	"confidence" numeric,
	"follow_up_question" text,
	"flags" text[] DEFAULT '{}' NOT NULL,
	"tool_trace" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text,
	"prompt_version" text,
	"plot_id" bigint,
	"owner_id" bigint,
	"dealer_id" bigint,
	"customer_id" bigint,
	"reviewed_by" bigint,
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "draft_records_confidence_range" CHECK ("draft_records"."confidence" between 0 and 1),
	CONSTRAINT "draft_records_needs_info_has_question" CHECK ("draft_records"."status" <> 'NEEDS_INFO' or coalesce(trim("draft_records"."follow_up_question"), '') <> ''),
	CONSTRAINT "draft_records_decision_has_reviewer" CHECK ("draft_records"."status" not in ('APPROVED', 'REJECTED') or ("draft_records"."reviewed_by" is not null and "draft_records"."reviewed_at" is not null)),
	CONSTRAINT "draft_records_rejection_has_reason" CHECK ("draft_records"."status" <> 'REJECTED' or coalesce(trim("draft_records"."rejection_reason"), '') <> '')
);
--> statement-breakpoint
CREATE TABLE "inbound_messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inbound_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"channel" "message_channel" NOT NULL,
	"sender" text,
	"sender_name" text,
	"raw_text" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "record_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "record_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"draft_id" bigint NOT NULL,
	"field" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"user_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_block_id_blocks_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."blocks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installments" ADD CONSTRAINT "installments_plan_id_installment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."installment_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_installment_id_installments_id_fk" FOREIGN KEY ("installment_id") REFERENCES "public"."installments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approved_records" ADD CONSTRAINT "approved_records_draft_id_draft_records_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."draft_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approved_records" ADD CONSTRAINT "approved_records_approved_by_staff_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_message_id_inbound_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."inbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_message_id_inbound_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."inbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_records" ADD CONSTRAINT "draft_records_reviewed_by_staff_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_events" ADD CONSTRAINT "record_events_draft_id_draft_records_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."draft_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_events" ADD CONSTRAINT "record_events_user_id_staff_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_name_trgm_idx" ON "customers" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dealers_agency_name_trgm_idx" ON "dealers" USING gin ("agency_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dealers_agent_name_trgm_idx" ON "dealers" USING gin ("agent_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dealers_phone_idx" ON "dealers" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "owners_name_trgm_idx" ON "owners" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "owners_phone_idx" ON "owners" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "plots_block_size_status_idx" ON "plots" USING btree ("block_id","size_marla","status");--> statement-breakpoint
CREATE INDEX "plots_owner_idx" ON "plots" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "installment_plans_owner_idx" ON "installment_plans" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "installments_plan_due_idx" ON "installments" USING btree ("plan_id","due_date");--> statement-breakpoint
CREATE INDEX "payments_plot_paid_on_idx" ON "payments" USING btree ("plot_id","paid_on");--> statement-breakpoint
CREATE INDEX "payments_installment_idx" ON "payments" USING btree ("installment_id");--> statement-breakpoint
CREATE INDEX "payments_reference_idx" ON "payments" USING btree ("reference_no");--> statement-breakpoint
CREATE INDEX "approved_records_department_idx" ON "approved_records" USING btree ("department","approved_at");--> statement-breakpoint
CREATE INDEX "approved_records_approved_by_idx" ON "approved_records" USING btree ("approved_by");--> statement-breakpoint
CREATE INDEX "attachments_message_idx" ON "attachments" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "attachments_sha256_idx" ON "attachments" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "draft_records_inbox_idx" ON "draft_records" USING btree ("department","status","created_at");--> statement-breakpoint
CREATE INDEX "draft_records_message_idx" ON "draft_records" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "draft_records_plot_idx" ON "draft_records" USING btree ("plot_id");--> statement-breakpoint
CREATE INDEX "draft_records_owner_idx" ON "draft_records" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "draft_records_dealer_idx" ON "draft_records" USING btree ("dealer_id");--> statement-breakpoint
CREATE INDEX "draft_records_customer_idx" ON "draft_records" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "draft_records_reviewed_by_idx" ON "draft_records" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "inbound_messages_received_idx" ON "inbound_messages" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "inbound_messages_sender_idx" ON "inbound_messages" USING btree ("sender");--> statement-breakpoint
CREATE INDEX "record_events_draft_idx" ON "record_events" USING btree ("draft_id","created_at");--> statement-breakpoint
CREATE INDEX "record_events_user_idx" ON "record_events" USING btree ("user_id");