import { and, between, eq, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import { invoiceMonthFor, type CardCycle } from "../../domain/cards";
import { firstDay, lastDay, monthOf, shiftMonth, type IsoDate, type MonthKey } from "../../domain/dates";
import { buildLedger, occurrenceKey, type LedgerDeposit, type LedgerRecurring, type LedgerTransaction } from "../../domain/ledger";
import { findPriceChanges, type PriceChange } from "../../domain/insights";
import type { Cents } from "../../domain/money";
import { isWholeMonth } from "../../domain/outlook";
import { occurrencesBetween } from "../../domain/recurrence";
import type { LedgerEntry } from "../../domain/types";
import type { Ctx } from "../context";
import { inBatches } from "../db/batches";
import { goalEntry, investment, investmentEntry, recurring, recurringSkip, transaction, wallet } from "../db/schema";
import { roomLeft } from "./limits";
import { cardOf } from "./wallets";

type TransactionRow = typeof transaction.$inferSelect;

export const toLedgerTransaction = (row: TransactionRow): LedgerTransaction => ({
  id: row.id,
  kind: row.kind as LedgerTransaction["kind"],
  description: row.description,
  amount: row.amount,
  date: row.date,
  walletId: row.walletId,
  categoryId: row.categoryId,
  method: row.method,
  paid: row.paid,
  recurringId: row.recurringId,
  occurrenceDate: row.occurrenceDate,
  installment: row.installmentGroup
    ? { groupId: row.installmentGroup, number: row.installmentNumber!, count: row.installmentCount! }
    : null,
  invoiceMonth: row.invoiceMonth,
  notes: row.notes,
});

export async function loadCards({ db, userId }: Ctx): Promise<Map<string, CardCycle>> {
  const rows = await db.select().from(wallet).where(and(eq(wallet.userId, userId), eq(wallet.kind, "credit_card")));
  return new Map(rows.map((row) => [row.id, cardOf(row)!]));
}

/** Ocorrências de fixos que já viraram transação ou aplicação, ou foram puladas. */
export async function settledOccurrences({ db, userId }: Ctx, from: IsoDate, to: IsoDate): Promise<Set<string>> {
  const found = await Promise.all(
    [transaction, investmentEntry, recurringSkip].map((table) =>
      db
        .select({ id: table.recurringId, date: table.occurrenceDate })
        .from(table)
        .where(and(eq(table.userId, userId), isNotNull(table.recurringId), between(table.occurrenceDate, from, to))),
    ),
  );
  return new Set(found.flat().map((row) => occurrenceKey(row.id!, row.date!)));
}

/** A aplicação que uma ocorrência de investimento fixo vira ao ser confirmada. */
export const depositOf = (
  rule: typeof recurring.$inferSelect, occurrenceDate: IsoDate, { amount = rule.amount, date = occurrenceDate }: { amount?: Cents; date?: IsoDate } = {},
): typeof investmentEntry.$inferInsert => ({
  userId: rule.userId, investmentId: rule.investmentId!, kind: "deposit", amount, date, walletId: rule.walletId, recurringId: rule.id, occurrenceDate,
});

/** Aplicações que vieram de investimentos fixos, com o nome de onde o dinheiro está. */
export async function fixedDeposits({ db, userId }: Ctx, where: SQL | undefined): Promise<LedgerDeposit[]> {
  const rows = await db
    .select({ entry: investmentEntry, description: investment.name })
    .from(investmentEntry)
    .innerJoin(investment, and(eq(investment.userId, investmentEntry.userId), eq(investment.id, investmentEntry.investmentId)))
    .where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.recurringId), where));
  return rows.map(({ entry: { id, amount, date, walletId, recurringId, occurrenceDate }, description }) => ({
    id, description, amount, date, walletId: walletId!, recurringId: recurringId!, occurrenceDate: occurrenceDate!,
  }));
}

/** Livro-caixa de um período. Todas as telas partem daqui. */
export async function loadLedger(ctx: Ctx, from: IsoDate, to: IsoDate): Promise<LedgerEntry[]> {
  const { db, userId, today } = ctx;
  const [transactions, deposits, rules, settled, cards] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.userId, userId), ne(transaction.kind, "transfer"), between(transaction.date, from, to))),
    fixedDeposits(ctx, between(investmentEntry.date, from, to)),
    db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.paused, false))),
    settledOccurrences(ctx, from, to),
    loadCards(ctx),
  ]);
  return buildLedger({
    from,
    to,
    today,
    transactions: transactions.map(toLedgerTransaction),
    deposits,
    recurring: rules satisfies LedgerRecurring[],
    settled,
    cards,
  });
}

export const loadMonth = (ctx: Ctx, month: MonthKey): Promise<LedgerEntry[]> =>
  loadLedger(ctx, firstDay(month), lastDay(month));

/**
 * Desde quando a pessoa anota o que gasta. Vale o primeiro gasto do dia a dia, porque um
 * fixo ou uma parcela pode entrar com data antiga; sem nenhum, vale o primeiro lançamento.
 */
export async function trackingSince({ db, userId }: Ctx): Promise<IsoDate | null> {
  const { date, kind, recurringId, installmentGroup } = transaction;
  const everyday = and(eq(kind, "expense"), isNull(recurringId), isNull(installmentGroup));
  const [row] = await db
    .select({ since: sql<IsoDate | null>`coalesce(min(${date}) filter (where ${everyday}), min(${date}))` })
    .from(transaction)
    .where(and(eq(transaction.userId, userId), ne(kind, "transfer")));
  return row.since;
}

export interface History {
  /** Os três últimos meses que já acabaram, só os anotados por inteiro: é deles que sai toda média. */
  whole: LedgerEntry[];
  since: IsoDate | null;
}

/** O que veio antes de `month`. Visto de um mês futuro, o atual ainda está pela metade e os próximos só têm os fixos. */
export async function loadHistory(ctx: Ctx, month: MonthKey): Promise<History> {
  const current = monthOf(ctx.today);
  const end = month < current ? month : current;
  const [entries, since] = await Promise.all([
    loadLedger(ctx, firstDay(shiftMonth(end, -3)), lastDay(shiftMonth(end, -1))), trackingSince(ctx),
  ]);
  return { whole: entries.filter((e) => isWholeMonth(monthOf(e.date), since)), since };
}

/**
 * Quanto foi guardado no mês: metas e investimentos, já descontadas as retiradas. O que não saiu de
 * uma conta, como o CDB antigo que a pessoa está cadastrando agora, não mexe no dinheiro do mês.
 */
export async function savedInMonth({ db, userId }: Ctx, month: MonthKey): Promise<Cents> {
  const range = [firstDay(month), lastDay(month)] as const;
  const [[goals], [investments]] = await Promise.all([
    db
      .select({ total: sql<string>`coalesce(sum(${goalEntry.amount}), 0)` })
      .from(goalEntry)
      .where(and(eq(goalEntry.userId, userId), between(goalEntry.date, ...range))),
    db
      .select({
        total: sql<string>`coalesce(sum(case ${investmentEntry.kind} when 'deposit' then ${investmentEntry.amount} when 'withdrawal' then -${investmentEntry.amount} else 0 end), 0)`,
      })
      .from(investmentEntry)
      .where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.walletId), between(investmentEntry.date, ...range))),
  ]);
  return Number(goals.total) + Number(investments.total);
}

/**
 * Registra os fixos em débito automático que já venceram. Pode rodar quantas
 * vezes for: o índice único por regra e data impede duplicar.
 */
export async function registerDue(ctx: Ctx, onlyRule?: string): Promise<number> {
  const { db, userId, today } = ctx;
  const rules = await db
    .select()
    .from(recurring)
    .where(
      and(
        eq(recurring.userId, userId),
        eq(recurring.autopay, true),
        eq(recurring.paused, false),
        onlyRule ? eq(recurring.id, onlyRule) : undefined,
      ),
    );
  const due = rules.filter((rule) => rule.startDate <= today);
  if (due.length === 0) return 0;

  const from = due.reduce((min, rule) => (rule.startDate < min ? rule.startDate : min), today);
  const [settled, cards] = await Promise.all([settledOccurrences(ctx, from, today), loadCards(ctx)]);
  const missing = due.flatMap((rule) => occurrencesBetween(rule, rule.startDate, today).filter((date) => !settled.has(occurrenceKey(rule.id, date))).map((date) => ({ rule, date })));
  if (missing.length === 0) return 0;

  return db.transaction(async (tx) => {
    // Numa conta cheia entra só o que cabe: isto roda ao abrir o sistema, e abrir não pode falhar.
    const payments = missing.filter(({ rule }) => rule.kind !== "investment").slice(0, await roomLeft({ db: tx, userId }, "transaction"));
    const deposits = missing.filter(({ rule }) => rule.kind === "investment").slice(0, await roomLeft({ db: tx, userId }, "investmentEntry"));
    for (const part of inBatches(payments)) {
      await tx.insert(transaction).values(part.map(({ rule, date }) => {
        const card = cards.get(rule.walletId);
        return {
          userId,
          kind: rule.kind as "income" | "expense",
          description: rule.description,
          amount: rule.amount,
          date,
          walletId: rule.walletId,
          categoryId: rule.categoryId,
          method: rule.method,
          paid: true,
          invoiceMonth: card ? invoiceMonthFor(date, card) : null,
          recurringId: rule.id,
          occurrenceDate: date,
        };
      })).onConflictDoNothing();
    }
    for (const part of inBatches(deposits)) await tx.insert(investmentEntry).values(part.map(({ rule, date }) => depositOf(rule, date))).onConflictDoNothing();
    return payments.length + deposits.length;
  });
}

/** Fixos que neste mês vieram com valor diferente do costume. */
export async function priceChanges({ db, userId }: Ctx, month: MonthKey): Promise<PriceChange[]> {
  const rows = await db
    .select({
      recurringId: recurring.id,
      description: recurring.description,
      frequency: recurring.frequency,
      amount: transaction.amount,
      date: transaction.occurrenceDate,
    })
    .from(transaction)
    .innerJoin(recurring, and(eq(recurring.id, transaction.recurringId), eq(recurring.userId, transaction.userId)))
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.kind, "expense"),
        // Três cobranças antes desta; para as anuais, isso são três anos.
        between(transaction.occurrenceDate, firstDay(shiftMonth(month, -37)), lastDay(month)),
      ),
    );
  return findPriceChanges(rows.map((row) => ({ ...row, date: row.date! })), month);
}
