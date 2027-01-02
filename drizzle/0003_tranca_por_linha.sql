-- Sem regras, só o dono das tabelas, que é o usuário do próprio Garoupa, enxerga as linhas. Qualquer outra
-- porta do banco, como a Data API do Neon, responde vazio mesmo que alguém a abra sem querer.
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "category" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "goal" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "goal_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "login_attempt" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_rate" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_rate_sync" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rate_limit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recurring" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recurring_skip" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transaction" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "wallet" ENABLE ROW LEVEL SECURITY;