import { and, asc, eq, gte } from "drizzle-orm";
import { addDays, type IsoDate } from "../../domain/dates";
import type { Cents } from "../../domain/money";
import { monthlyAmount, nextOccurrence, occurrencesBetween, yearlyAmount, type Frequency } from "../../domain/recurrence";
import type { EntryKind, Method } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { category, recurring, recurringSkip, transaction } from "../db/schema";
import { occurrenceKey } from "../../domain/ledger";
import { registerDue, settledOccurrences } from "./ledger";
import { cardOf, getWallet } from "./wallets";

export interface RecurringInput {
  kind: EntryKind;
  description: string;
  amount: Cents;
  walletId: string;
  categoryId: string | null;
  method: Method;
  frequency: Frequency;
  /** Próximo vencimento, do jeito que a pessoa vê na tela. */
  nextDate: IsoDate;
  endDate: IsoDate | null;
  autopay: boolean;
}

export interface RecurringView {
  id: string;
  kind: EntryKind;
  description: string;
  amount: Cents;
  walletId: string;
  categoryId: string | null;
  method: Method;
  frequency: Frequency;
  startDate: IsoDate;
  endDate: IsoDate | null;
  autopay: boolean;
  paused: boolean;
  /** Próxima ocorrência que ainda não foi registrada; null quando terminou. */
  nextDate: IsoDate | null;
  perMonth: Cents;
  perYear: Cents;
}

/** Primeira ocorrência de hoje em diante que ainda não foi paga nem pulada. */
async function nextOpen(ctx: Ctx, rules: Array<typeof recurring.$inferSelect>): Promise<Map<string, IsoDate | null>> {
  const horizon = addDays(ctx.today, 800);
  const settled = await settledOccurrences(ctx, ctx.today, horizon);
  return new Map(
    rules.map((rule) => {
      let date = nextOccurrence(rule, ctx.today);
      while (date && settled.has(occurrenceKey(rule.id, date))) date = date > horizon ? null : nextOccurrence(rule, addDays(date, 1));
      return [rule.id, date];
    }),
  );
}

export async function listRecurring(ctx: Ctx): Promise<RecurringView[]> {
  const rules = await ctx.db
    .select()
    .from(recurring)
    .where(eq(recurring.userId, ctx.userId))
    .orderBy(asc(recurring.createdAt));
  const next = await nextOpen(ctx, rules);
  return rules
    .map((rule) => ({
      id: rule.id,
      kind: rule.kind,
      description: rule.description,
      amount: rule.amount,
      walletId: rule.walletId,
      categoryId: rule.categoryId,
      method: rule.method,
      frequency: rule.frequency,
      startDate: rule.startDate,
      endDate: rule.endDate,
      autopay: rule.autopay,
      paused: rule.paused,
      nextDate: next.get(rule.id) ?? null,
      perMonth: monthlyAmount(rule.amount, rule.frequency),
      perYear: yearlyAmount(rule.amount, rule.frequency),
    }))
    .sort((a, b) => Number(a.paused) - Number(b.paused) || (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999"));
}

async function validate(ctx: Ctx, input: RecurringInput): Promise<{ method: Method }> {
  const { db, userId } = ctx;
  if (input.endDate && input.endDate < input.nextDate) throw new UserError("O fim precisa ser depois do próximo vencimento.", "endDate");
  if (input.categoryId) {
    const [row] = await db
      .select({ kind: category.kind })
      .from(category)
      .where(and(eq(category.userId, userId), eq(category.id, input.categoryId)));
    if (row?.kind !== input.kind) throw new UserError("Escolha uma categoria da lista.", "categoryId");
  }
  const card = cardOf(await getWallet(ctx, input.walletId));
  if (card && input.kind === "income") throw new UserError("Receita precisa cair numa conta, não num cartão.", "walletId");
  return { method: card ? "credit" : input.method };
}

export async function createRecurring(ctx: Ctx, input: RecurringInput): Promise<string> {
  const { method } = await validate(ctx, input);
  const { nextDate, ...values } = input;
  const [row] = await ctx.db
    .insert(recurring)
    .values({ ...values, method, userId: ctx.userId, startDate: nextDate })
    .returning({ id: recurring.id });
  if (input.autopay) await registerDue(ctx, row.id);
  return row.id;
}

export async function updateRecurring(ctx: Ctx, id: string, input: RecurringInput): Promise<void> {
  const { db, userId } = ctx;
  const { method } = await validate(ctx, input);
  const [rule] = await db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!rule) throw new UserError("Esse gasto fixo não existe mais.");
  const { nextDate, ...values } = input;
  // Mudar a data ou a frequência vale daqui para a frente. Mexer no início da
  // regra sem isso faria surgirem cobranças em meses que já passaram.
  const expected = (await nextOpen(ctx, [rule])).get(id);
  const rescheduled = input.frequency !== rule.frequency || nextDate !== expected;
  await db
    .update(recurring)
    .set({ ...values, method, startDate: rescheduled ? nextDate : rule.startDate })
    .where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (input.autopay) await registerDue(ctx, id);
}

/** Ao retomar, o tempo pausado não vira cobrança: as datas perdidas são puladas. */
export async function setRecurringPaused(ctx: Ctx, id: string, paused: boolean): Promise<void> {
  const { db, userId, today } = ctx;
  const [rule] = await db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!rule) throw new UserError("Esse gasto fixo não existe mais.");
  if (!paused && rule.paused) {
    const settled = await settledOccurrences(ctx, rule.startDate, today);
    const missed = occurrencesBetween(rule, rule.startDate, addDays(today, -1)).filter((date) => !settled.has(occurrenceKey(id, date)));
    if (missed.length) {
      await db.insert(recurringSkip).values(missed.map((occurrenceDate) => ({ userId, recurringId: id, occurrenceDate }))).onConflictDoNothing();
    }
  }
  await db.update(recurring).set({ paused }).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!paused && rule.autopay) await registerDue(ctx, id);
}

/** O histórico fica: só deixa de gerar novas cobranças. */
export async function deleteRecurring({ db, userId }: Ctx, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(transaction)
      .set({ recurringId: null, occurrenceDate: null })
      .where(and(eq(transaction.userId, userId), eq(transaction.recurringId, id)));
    await tx.delete(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  });
}

/** Vencimentos de um período, com o que já foi pago: alimenta o calendário. */
export async function recurringCalendar(ctx: Ctx, from: IsoDate, to: IsoDate) {
  const [rules, settled, skipped] = await Promise.all([
    listRecurring(ctx),
    settledOccurrences(ctx, from, to),
    ctx.db
      .select({ id: recurringSkip.recurringId, date: recurringSkip.occurrenceDate })
      .from(recurringSkip)
      .where(and(eq(recurringSkip.userId, ctx.userId), gte(recurringSkip.occurrenceDate, from))),
  ]);
  const skips = new Set(skipped.map((s) => occurrenceKey(s.id, s.date)));
  return rules
    .filter((rule) => !rule.paused)
    .flatMap((rule) =>
      occurrencesBetween(rule, from, to)
        .filter((date) => !skips.has(occurrenceKey(rule.id, date)))
        .map((date) => ({ rule, date, done: settled.has(occurrenceKey(rule.id, date)) })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}
