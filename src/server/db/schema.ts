import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, doublePrecision, foreignKey, index, integer, pgTable as openTable, primaryKey, smallint, text,
  timestamp, unique, uniqueIndex,
} from "drizzle-orm/pg-core";
import { INDEXERS, INVESTMENT_KINDS } from "../../domain/investments";
import { FREQUENCIES } from "../../domain/recurrence";
import { FIXED_KINDS, METHODS, NOTES, WALLET_KINDS } from "../../domain/types";

/**
 * Toda tabela nasce trancada por linha. Como nenhuma regra de acesso é escrita, só o dono do banco, que é o Garoupa,
 * lê e grava. Outro papel que ganhe acesso às tabelas, como o da API de dados do Neon, não enxerga linha nenhuma.
 */
const pgTable = ((...table: Parameters<typeof openTable>) => openTable(...table).enableRLS()) as typeof openTable;

/** Dinheiro no banco também é inteiro, em centavos. */
const cents = (name: string) => bigint(name, { mode: "number" });
const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`);

/* ───────────── Usuários e sessões (tabelas do Better Auth) ───────────── */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

const ownedByUser = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: ownedByUser(),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: ownedByUser(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Tentativas de senha por e-mail, venham do IP que vierem. A chave é um hash. */
export const loginAttempt = pgTable("login_attempt", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────── Finanças ───────────── */

export const preferences = pgTable("preferences", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  /** Teto de gastos do mês; nulo usa o que entra. */
  monthlyLimit: cents("monthly_limit"),
  /** Cédula que dá a cor do círculo do mês. */
  note: text("note", { enum: NOTES }).notNull().default("garoupa"),
  onboarded: boolean("onboarded").notNull().default(false),
  /** Verdadeiro enquanto a conta mostra os dados de exemplo. */
  sample: boolean("sample").notNull().default(false),
  /** O tutorial do primeiro acesso já foi visto ou pulado. */
  tutorialSeen: boolean("tutorial_seen").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [check("preferences_limit_positive", sql`${t.monthlyLimit} is null or ${t.monthlyLimit} > 0`)]);

/** Contas, dinheiro em espécie, vales e cartões de crédito. */
export const wallet = pgTable("wallet", {
  id: id(),
  userId: ownedByUser(),
  name: text("name").notNull(),
  kind: text("kind", { enum: WALLET_KINDS }).notNull(),
  color: text("color", { enum: NOTES }).notNull().default("garoupa"),
  openingBalance: cents("opening_balance").notNull().default(0),
  creditLimit: cents("credit_limit"),
  closingDay: smallint("closing_day"),
  dueDay: smallint("due_day"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  // Alvo das chaves compostas: garante que uma linha só aponte para dados do mesmo dono.
  unique("wallet_owner").on(t.userId, t.id),
  check("wallet_kind", oneOf("kind", WALLET_KINDS)),
  // O coalesce é necessário: uma regra que dá nulo passa, e o cartão ficaria sem dia.
  check("wallet_card_days", sql`${t.kind} <> 'credit_card' or (coalesce(${t.closingDay}, 0) between 1 and 31 and coalesce(${t.dueDay}, 0) between 1 and 31)`),
]);

export const category = pgTable("category", {
  id: id(),
  userId: ownedByUser(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["income", "expense"] }).notNull(),
  icon: text("icon").notNull().default("dots"),
  color: text("color", { enum: NOTES }).notNull().default("lobo-guara"),
  /** Categorias que já vêm prontas têm um apelido fixo, usado para sugerir pela descrição. */
  slug: text("slug"),
  budget: cents("budget"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  unique("category_owner").on(t.userId, t.id),
  uniqueIndex("category_name_unique").on(t.userId, t.kind, sql`lower(${t.name})`),
  check("category_budget_positive", sql`${t.budget} is null or ${t.budget} > 0`),
]);

/** Receitas, gastos e investimentos fixos. */
export const recurring = pgTable("recurring", {
  id: id(),
  userId: ownedByUser(),
  kind: text("kind", { enum: FIXED_KINDS }).notNull(),
  /** Nos investimentos, o nome de onde o dinheiro é aplicado. */
  description: text("description").notNull(),
  amount: cents("amount").notNull(),
  walletId: text("wallet_id").notNull(),
  categoryId: text("category_id"),
  method: text("method", { enum: METHODS }).notNull(),
  frequency: text("frequency", { enum: FREQUENCIES }).notNull().default("monthly"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }),
  /** Débito automático: vira transação paga sozinho no dia. */
  autopay: boolean("autopay").notNull().default(false),
  paused: boolean("paused").notNull().default(false),
  /** Só nos investimentos: onde cada confirmação aplica o dinheiro. */
  investmentId: text("investment_id"),
  createdAt: createdAt(),
}, (t) => [
  unique("recurring_owner").on(t.userId, t.id),
  index("recurring_user_idx").on(t.userId),
  foreignKey({ name: "recurring_wallet_fk", columns: [t.userId, t.walletId], foreignColumns: [wallet.userId, wallet.id] }),
  foreignKey({ name: "recurring_category_fk", columns: [t.userId, t.categoryId], foreignColumns: [category.userId, category.id] }),
  foreignKey({ name: "recurring_investment_fk", columns: [t.userId, t.investmentId], foreignColumns: [investment.userId, investment.id] }),
  check("recurring_amount_positive", sql`${t.amount} > 0`),
  check("recurring_investment_shape", sql`(${t.kind} = 'investment') = (${t.investmentId} is not null)`),
]);

/** Ocorrências que a pessoa decidiu pular ("esse mês não teve"). */
export const recurringSkip = pgTable("recurring_skip", {
  userId: ownedByUser(),
  recurringId: text("recurring_id").notNull(),
  occurrenceDate: date("occurrence_date", { mode: "string" }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.recurringId, t.occurrenceDate] }),
  foreignKey({ name: "recurring_skip_owner_fk", columns: [t.userId, t.recurringId], foreignColumns: [recurring.userId, recurring.id] }).onDelete("cascade"),
]);

export const transaction = pgTable("transaction", {
  id: id(),
  userId: ownedByUser(),
  kind: text("kind", { enum: ["income", "expense", "transfer"] }).notNull(),
  description: text("description").notNull(),
  amount: cents("amount").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  /** De onde saiu (gasto e transferência) ou onde entrou (receita). */
  walletId: text("wallet_id").notNull(),
  /** Só em transferências. Pagar fatura é transferir para o cartão. */
  toWalletId: text("to_wallet_id"),
  categoryId: text("category_id"),
  method: text("method", { enum: METHODS }).notNull(),
  paid: boolean("paid").notNull().default(true),
  /** Mês de vencimento da fatura, "2027-01". */
  invoiceMonth: text("invoice_month"),
  installmentGroup: text("installment_group"),
  installmentNumber: smallint("installment_number"),
  installmentCount: smallint("installment_count"),
  recurringId: text("recurring_id"),
  occurrenceDate: date("occurrence_date", { mode: "string" }),
  notes: text("notes"),
  /** Identificador do extrato: reimportar o mesmo arquivo não duplica. */
  importKey: text("import_key"),
  createdAt: createdAt(),
}, (t) => [
  index("transaction_user_date_idx").on(t.userId, t.date),
  index("transaction_invoice_idx").on(t.userId, t.walletId, t.invoiceMonth),
  index("transaction_group_idx").on(t.userId, t.installmentGroup),
  uniqueIndex("transaction_occurrence_unique").on(t.recurringId, t.occurrenceDate),
  uniqueIndex("transaction_import_unique").on(t.userId, t.walletId, t.importKey),
  foreignKey({ name: "transaction_wallet_fk", columns: [t.userId, t.walletId], foreignColumns: [wallet.userId, wallet.id] }),
  foreignKey({ name: "transaction_to_wallet_fk", columns: [t.userId, t.toWalletId], foreignColumns: [wallet.userId, wallet.id] }),
  foreignKey({ name: "transaction_category_fk", columns: [t.userId, t.categoryId], foreignColumns: [category.userId, category.id] }),
  foreignKey({ name: "transaction_recurring_fk", columns: [t.userId, t.recurringId], foreignColumns: [recurring.userId, recurring.id] }),
  check("transaction_amount_positive", sql`${t.amount} > 0`),
  check("transaction_transfer_shape", sql`(${t.kind} = 'transfer') = (${t.toWalletId} is not null)`),
  check("transaction_transfer_distinct", sql`${t.toWalletId} is null or ${t.toWalletId} <> ${t.walletId}`),
]);

export const goal = pgTable("goal", {
  id: id(),
  userId: ownedByUser(),
  name: text("name").notNull(),
  target: cents("target").notNull(),
  deadline: date("deadline", { mode: "string" }),
  color: text("color", { enum: NOTES }).notNull().default("onca"),
  /** Quando ligada a um investimento, o progresso é o valor dele. */
  investmentId: text("investment_id"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  unique("goal_owner").on(t.userId, t.id),
  foreignKey({ name: "goal_investment_fk", columns: [t.userId, t.investmentId], foreignColumns: [investment.userId, investment.id] }),
  check("goal_target_positive", sql`${t.target} > 0`),
]);

/** Dinheiro separado para a meta; valor negativo é retirada. */
export const goalEntry = pgTable("goal_entry", {
  id: id(),
  userId: ownedByUser(),
  goalId: text("goal_id").notNull(),
  amount: cents("amount").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("goal_entry_user_date_idx").on(t.userId, t.date),
  foreignKey({ name: "goal_entry_owner_fk", columns: [t.userId, t.goalId], foreignColumns: [goal.userId, goal.id] }).onDelete("cascade"),
  check("goal_entry_not_zero", sql`${t.amount} <> 0`),
]);

export const investment = pgTable("investment", {
  id: id(),
  userId: ownedByUser(),
  name: text("name").notNull(),
  institution: text("institution"),
  kind: text("kind", { enum: INVESTMENT_KINDS }).notNull(),
  indexer: text("indexer", { enum: INDEXERS }).notNull(),
  /** CDI: % do índice. Demais: % ao ano. */
  rate: doublePrecision("rate").notNull().default(0),
  maturity: date("maturity", { mode: "string" }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [unique("investment_owner").on(t.userId, t.id)]);

export const investmentEntry = pgTable("investment_entry", {
  id: id(),
  userId: ownedByUser(),
  investmentId: text("investment_id").notNull(),
  kind: text("kind", { enum: ["deposit", "withdrawal", "valuation"] }).notNull(),
  amount: cents("amount").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  /** Conta de onde saiu ou para onde voltou o dinheiro. */
  walletId: text("wallet_id"),
  /** Só nas aplicações que vieram de um investimento fixo. */
  recurringId: text("recurring_id"),
  occurrenceDate: date("occurrence_date", { mode: "string" }),
  createdAt: createdAt(),
}, (t) => [
  index("investment_entry_user_date_idx").on(t.userId, t.date),
  uniqueIndex("investment_entry_occurrence_unique").on(t.recurringId, t.occurrenceDate),
  foreignKey({ name: "investment_entry_owner_fk", columns: [t.userId, t.investmentId], foreignColumns: [investment.userId, investment.id] }).onDelete("cascade"),
  foreignKey({ name: "investment_entry_wallet_fk", columns: [t.userId, t.walletId], foreignColumns: [wallet.userId, wallet.id] }),
  foreignKey({ name: "investment_entry_recurring_fk", columns: [t.userId, t.recurringId], foreignColumns: [recurring.userId, recurring.id] }),
  check("investment_entry_amount", sql`${t.amount} > 0 or (${t.kind} = 'valuation' and ${t.amount} = 0)`),
  check("investment_entry_fixed_shape", sql`${t.recurringId} is null or (${t.kind} = 'deposit' and ${t.walletId} is not null and ${t.occurrenceDate} is not null)`),
]);

/** Taxas públicas do Banco Central, iguais para todo mundo. */
export const marketRate = pgTable("market_rate", {
  series: text("series", { enum: ["cdi", "selic", "ipca", "savings"] }).notNull(),
  date: date("date", { mode: "string" }).notNull(),
  value: doublePrecision("value").notNull(),
}, (t) => [primaryKey({ columns: [t.series, t.date] })]);

/** Quando cada série foi consultada e desde quando ela está completa. */
export const marketRateSync = pgTable("market_rate_sync", {
  series: text("series", { enum: ["cdi", "selic", "ipca", "savings"] }).primaryKey(),
  since: date("since", { mode: "string" }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});
