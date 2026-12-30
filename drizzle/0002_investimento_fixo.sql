-- Investimento fixo: a regra diz onde o dinheiro é aplicado, e cada aplicação confirmada lembra de que regra veio.
ALTER TABLE "investment_entry" ADD COLUMN "recurring_id" text;--> statement-breakpoint
ALTER TABLE "investment_entry" ADD COLUMN "occurrence_date" date;--> statement-breakpoint
ALTER TABLE "recurring" ADD COLUMN "investment_id" text;--> statement-breakpoint
ALTER TABLE "investment_entry" ADD CONSTRAINT "investment_entry_recurring_fk" FOREIGN KEY ("user_id","recurring_id") REFERENCES "public"."recurring"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_investment_fk" FOREIGN KEY ("user_id","investment_id") REFERENCES "public"."investment"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "investment_entry_occurrence_unique" ON "investment_entry" USING btree ("recurring_id","occurrence_date");--> statement-breakpoint
ALTER TABLE "investment_entry" ADD CONSTRAINT "investment_entry_fixed_shape" CHECK ("investment_entry"."recurring_id" is null or ("investment_entry"."kind" = 'deposit' and "investment_entry"."wallet_id" is not null and "investment_entry"."occurrence_date" is not null));--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_investment_shape" CHECK (("recurring"."kind" = 'investment') = ("recurring"."investment_id" is not null));
