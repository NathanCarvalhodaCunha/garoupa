CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"icon" text DEFAULT 'dots' NOT NULL,
	"color" text DEFAULT 'lobo-guara' NOT NULL,
	"slug" text,
	"budget" bigint,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_owner" UNIQUE("user_id","id"),
	CONSTRAINT "category_budget_positive" CHECK ("category"."budget" is null or "category"."budget" > 0)
);
--> statement-breakpoint
CREATE TABLE "goal" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"target" bigint NOT NULL,
	"deadline" date,
	"color" text DEFAULT 'onca' NOT NULL,
	"investment_id" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_owner" UNIQUE("user_id","id"),
	CONSTRAINT "goal_target_positive" CHECK ("goal"."target" > 0)
);
--> statement-breakpoint
CREATE TABLE "goal_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"goal_id" text NOT NULL,
	"amount" bigint NOT NULL,
	"date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_entry_not_zero" CHECK ("goal_entry"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "investment" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"institution" text,
	"kind" text NOT NULL,
	"indexer" text NOT NULL,
	"rate" double precision DEFAULT 0 NOT NULL,
	"maturity" date,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_owner" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "investment_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"investment_id" text NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"date" date NOT NULL,
	"wallet_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_entry_amount" CHECK ("investment_entry"."amount" > 0 or ("investment_entry"."kind" = 'valuation' and "investment_entry"."amount" = 0))
);
--> statement-breakpoint
CREATE TABLE "login_attempt" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_rate" (
	"series" text NOT NULL,
	"date" date NOT NULL,
	"value" double precision NOT NULL,
	CONSTRAINT "market_rate_series_date_pk" PRIMARY KEY("series","date")
);
--> statement-breakpoint
CREATE TABLE "market_rate_sync" (
	"series" text PRIMARY KEY NOT NULL,
	"since" date NOT NULL,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"monthly_limit" bigint,
	"note" text DEFAULT 'garoupa' NOT NULL,
	"onboarded" boolean DEFAULT false NOT NULL,
	"sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preferences_limit_positive" CHECK ("preferences"."monthly_limit" is null or "preferences"."monthly_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "recurring" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"amount" bigint NOT NULL,
	"wallet_id" text NOT NULL,
	"category_id" text,
	"method" text NOT NULL,
	"frequency" text DEFAULT 'monthly' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"autopay" boolean DEFAULT false NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_owner" UNIQUE("user_id","id"),
	CONSTRAINT "recurring_amount_positive" CHECK ("recurring"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "recurring_skip" (
	"user_id" text NOT NULL,
	"recurring_id" text NOT NULL,
	"occurrence_date" date NOT NULL,
	CONSTRAINT "recurring_skip_recurring_id_occurrence_date_pk" PRIMARY KEY("recurring_id","occurrence_date")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "transaction" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"amount" bigint NOT NULL,
	"date" date NOT NULL,
	"wallet_id" text NOT NULL,
	"to_wallet_id" text,
	"category_id" text,
	"method" text NOT NULL,
	"paid" boolean DEFAULT true NOT NULL,
	"invoice_month" text,
	"installment_group" text,
	"installment_number" smallint,
	"installment_count" smallint,
	"recurring_id" text,
	"occurrence_date" date,
	"notes" text,
	"import_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_amount_positive" CHECK ("transaction"."amount" > 0),
	CONSTRAINT "transaction_transfer_shape" CHECK (("transaction"."kind" = 'transfer') = ("transaction"."to_wallet_id" is not null)),
	CONSTRAINT "transaction_transfer_distinct" CHECK ("transaction"."to_wallet_id" is null or "transaction"."to_wallet_id" <> "transaction"."wallet_id")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"color" text DEFAULT 'garoupa' NOT NULL,
	"opening_balance" bigint DEFAULT 0 NOT NULL,
	"credit_limit" bigint,
	"closing_day" smallint,
	"due_day" smallint,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_owner" UNIQUE("user_id","id"),
	CONSTRAINT "wallet_kind" CHECK (kind in ('checking', 'savings', 'cash', 'benefit', 'credit_card')),
	CONSTRAINT "wallet_card_days" CHECK ("wallet"."kind" <> 'credit_card' or (coalesce("wallet"."closing_day", 0) between 1 and 31 and coalesce("wallet"."due_day", 0) between 1 and 31))
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_investment_fk" FOREIGN KEY ("user_id","investment_id") REFERENCES "public"."investment"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_entry" ADD CONSTRAINT "goal_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_entry" ADD CONSTRAINT "goal_entry_owner_fk" FOREIGN KEY ("user_id","goal_id") REFERENCES "public"."goal"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment" ADD CONSTRAINT "investment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_entry" ADD CONSTRAINT "investment_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_entry" ADD CONSTRAINT "investment_entry_owner_fk" FOREIGN KEY ("user_id","investment_id") REFERENCES "public"."investment"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_entry" ADD CONSTRAINT "investment_entry_wallet_fk" FOREIGN KEY ("user_id","wallet_id") REFERENCES "public"."wallet"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferences" ADD CONSTRAINT "preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_wallet_fk" FOREIGN KEY ("user_id","wallet_id") REFERENCES "public"."wallet"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_category_fk" FOREIGN KEY ("user_id","category_id") REFERENCES "public"."category"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_skip" ADD CONSTRAINT "recurring_skip_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_skip" ADD CONSTRAINT "recurring_skip_owner_fk" FOREIGN KEY ("user_id","recurring_id") REFERENCES "public"."recurring"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_wallet_fk" FOREIGN KEY ("user_id","wallet_id") REFERENCES "public"."wallet"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_to_wallet_fk" FOREIGN KEY ("user_id","to_wallet_id") REFERENCES "public"."wallet"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_category_fk" FOREIGN KEY ("user_id","category_id") REFERENCES "public"."category"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_recurring_fk" FOREIGN KEY ("user_id","recurring_id") REFERENCES "public"."recurring"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet" ADD CONSTRAINT "wallet_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "category_name_unique" ON "category" USING btree ("user_id","kind",lower("name"));--> statement-breakpoint
CREATE INDEX "goal_entry_user_date_idx" ON "goal_entry" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "investment_entry_user_date_idx" ON "investment_entry" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "recurring_user_idx" ON "recurring" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transaction_user_date_idx" ON "transaction" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "transaction_invoice_idx" ON "transaction" USING btree ("user_id","wallet_id","invoice_month");--> statement-breakpoint
CREATE INDEX "transaction_group_idx" ON "transaction" USING btree ("user_id","installment_group");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_occurrence_unique" ON "transaction" USING btree ("recurring_id","occurrence_date");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_import_unique" ON "transaction" USING btree ("user_id","wallet_id","import_key");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");