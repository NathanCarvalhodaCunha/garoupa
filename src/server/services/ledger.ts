import { and, between, eq, isNotNull, ne, sql } from "drizzle-orm";
import { invoiceMonthFor, type CardCycle } from "../../domain/cards";
import { firstDay, lastDay, shiftMonth, type IsoDate, type MonthKey } from "../../domain/dates";
import { buildLedger, occurrenceKey, type LedgerRecurring, type LedgerTransaction } from "../../domain/ledger";
import { findPriceChanges, type PriceChange } from "../../domain/insights";
import type { Cents } from "../../domain/money";
import { occurrencesBetween } from "../../domain/recurrence";
import type { LedgerEntry } from "../../domain/types";
import type { Ctx } from "../context";
import { inBatches } from "../db/batches";
import { goalEntry, investmentEntry, recurring, recurringSkip, transaction, wallet } from "../db/schema";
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

/** Ocorrências de fixos que já viraram transação ou foram puladas. */
export async function settledOccurrences({ db, userId }: Ctx, from: IsoDate, to: IsoDate): Promise<Set<string>> {
  const [registered, skipped] = await Promise.all([
    db
      .select({ id: transaction.recurringId, date: transaction.occurrenceDate })
      .from(transaction)
      .where(and(eq(transaction.userId, userId), isNotNull(transaction.recurringId), between(transaction.occurrenceDate, from, to))),
    db
      .select({ id: recurringSkip.recurringId, date: recurringSkip.occurrenceDate })
      .from(recurringSkip)
      .where(and(eq(recurringSkip.userId, userId), between(recurringSkip.occurrenceDate, from, to))),
  ]);
  return new Set([...registered, ...skipped].map((row) => occurrenceKey(row.id!, row.date!)));
}

/** Livro-caixa de um período. Todas as telas partem daqui. */
export async function loadLedger(ctx: Ctx, from: IsoDate, to: IsoDate): Promise<LedgerEntry[]> {
  const { db, userId, today } = ctx;
  const [transactions, rules, settled, cards] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.userId, userId), ne(transaction.kind, "transfer"), between(transaction.date, from, to))),
    db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.paused, false))),
    settledOccurrences(ctx, from, to),
    loadCards(ctx),
  ]);
  return buildLedger({
    from,
    to,
    today,
    transactions: transactions.map(toLedgerTransaction),
    recurring: rules satisfies LedgerRecurring[],
    settled,
    cards,
  });
}

export const loadMonth = (ctx: Ctx, month: MonthKey): Promise<LedgerEntry[]> =>
  loadLedger(ctx, firstDay(month), lastDay(month));

/** Os três meses anteriores: a base das médias. */
export const loadHistory = (ctx: Ctx, month: MonthKey): Promise<LedgerEntry[]> =>
  loadLedger(ctx, firstDay(shiftMonth(month, -3)), lastDay(shiftMonth(month, -1)));

/** Quanto foi guardado no mês: metas e investimentos, já descontadas as retiradas. */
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
      .where(and(eq(investmentEntry.userId, userId), between(investmentEntry.date, ...range))),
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
  const rows = due.flatMap((rule) => {
    const card = cards.get(rule.walletId);
    return occurrencesBetween(rule, rule.startDate, today)
      .filter((date) => !settled.has(occurrenceKey(rule.id, date)))
      .map((date) => ({
        userId,
        kind: rule.kind,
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
      }));
  });
  for (const part of inBatches(rows)) await db.insert(transaction).values(part).onConflictDoNothing();
  return rows.length;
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
