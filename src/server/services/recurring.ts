import { and, asc, between, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { addDays, addMonths, firstDay, type IsoDate, type MonthKey } from "../../domain/dates";
import type { FixedDeposits } from "../../domain/goals";
import type { Cents } from "../../domain/money";
import { isEveryMonth, monthlyAmount, nextOccurrence, occurrencesBetween, yearAhead, type Frequency } from "../../domain/recurrence";
import type { FixedKind, Method } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { category, investment, investmentEntry, recurring, recurringSkip, transaction } from "../db/schema";
import { occurrenceKey } from "../../domain/ledger";
import { registerDue, settledOccurrences } from "./ledger";
import { withRoom } from "./limits";
import { cardOf, getWallet } from "./wallets";

export interface RecurringInput {
  kind: FixedKind;
  /** Nos investimentos vale o nome de onde o dinheiro é aplicado. */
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
  /** Obrigatório nos investimentos e nulo no resto. */
  investmentId: string | null;
}

export interface RecurringView {
  id: string;
  kind: FixedKind;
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
  investmentId: string | null;
  /** Próxima ocorrência que ainda não foi registrada; null quando terminou. */
  nextDate: IsoDate | null;
  /** Quanto sai ou entra todo mês. Zero no que vem só de tempos em tempos, como a conta anual. */
  perMonth: Cents;
  /** Quanto soma nos próximos 12 meses, contando quando começa e quando acaba. */
  yearAhead: Cents;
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
      investmentId: rule.investmentId,
      nextDate: next.get(rule.id) ?? null,
      perMonth: isEveryMonth(rule.frequency) ? monthlyAmount(rule.amount, rule.frequency) : 0,
      yearAhead: yearAhead(rule, ctx.today),
    }))
    .sort((a, b) => Number(a.paused) - Number(b.paused) || (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999"));
}

/** De quanto em quanto tempo vem cada gasto fixo, sem os que terminaram antes de `month`. */
export async function expenseFrequencies({ db, userId }: Ctx, month: MonthKey): Promise<Map<string, Frequency>> {
  const rules = await db
    .select({ id: recurring.id, frequency: recurring.frequency })
    .from(recurring)
    .where(and(eq(recurring.userId, userId), eq(recurring.kind, "expense"), or(isNull(recurring.endDate), gte(recurring.endDate, firstDay(month)))));
  return new Map(rules.map((rule) => [rule.id, rule.frequency]));
}

/** O que cada investimento ainda vai receber dos fixos que não estão pausados, em até 50 anos. */
export async function comingDeposits(ctx: Ctx): Promise<Map<string, FixedDeposits>> {
  const { db, userId, today } = ctx;
  // O que venceu há pouco e espera a confirmação também conta: a previsão não pode piorar no próprio dia de aplicar.
  const [from, to] = [addMonths(today, -1), addMonths(today, 600)];
  const [rules, settled] = await Promise.all([
    db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.kind, "investment"), eq(recurring.paused, false))),
    settledOccurrences(ctx, from, to),
  ]);
  const found = new Map<string, Omit<FixedDeposits, "coming"> & { days: Map<IsoDate, Cents> }>();
  for (const { id, amount, investmentId, ...rule } of rules) {
    const dates = occurrencesBetween(rule, from, to).filter((date) => !settled.has(occurrenceKey(id, date)));
    if (dates.length === 0) continue;
    let place = found.get(investmentId!);
    if (!place) found.set(investmentId!, (place = { perMonth: 0, uneven: false, days: new Map() }));
    place.perMonth += monthlyAmount(amount, rule.frequency);
    place.uneven ||= !isEveryMonth(rule.frequency);
    for (const date of dates) place.days.set(date, (place.days.get(date) ?? 0) + amount);
  }
  return new Map([...found].map(([id, { days, ...place }]) => [id, { ...place, coming: [...days.keys()].sort().map((date) => ({ date, amount: days.get(date)! })) }]));
}

const NEXT: Record<FixedKind, string> = { expense: "do próximo vencimento", income: "do próximo recebimento", investment: "da próxima aplicação" };

/** Confere o que chegou e devolve o que cada tipo de fixo guarda do seu jeito. */
async function validate(ctx: Ctx, input: RecurringInput): Promise<Pick<RecurringInput, "description" | "method" | "categoryId" | "investmentId">> {
  const { db, userId } = ctx;
  if (input.endDate && input.endDate < input.nextDate) throw new UserError(`O fim precisa ser depois ${NEXT[input.kind]}.`, "endDate");
  const card = cardOf(await getWallet(ctx, input.walletId));
  if (input.kind === "investment") {
    if (card) throw new UserError("Escolha uma conta, não um cartão.", "walletId");
    const [target] = input.investmentId
      ? await db
          .select({ name: investment.name })
          .from(investment)
          .where(and(eq(investment.userId, userId), eq(investment.id, input.investmentId), isNull(investment.archivedAt)))
      : [];
    if (!target) throw new UserError("Escolha um investimento da lista.", "investmentId");
    return { description: target.name, method: "transfer", categoryId: null, investmentId: input.investmentId };
  }
  if (input.categoryId) {
    const [row] = await db
      .select({ kind: category.kind })
      .from(category)
      .where(and(eq(category.userId, userId), eq(category.id, input.categoryId)));
    if (row?.kind !== input.kind) throw new UserError("Escolha uma categoria da lista.", "categoryId");
  }
  if (card && input.kind === "income") throw new UserError("Receita precisa cair numa conta, não num cartão.", "walletId");
  return { description: input.description, method: card ? "credit" : input.method, categoryId: input.categoryId, investmentId: null };
}

export async function createRecurring(ctx: Ctx, input: RecurringInput): Promise<string> {
  const checked = await validate(ctx, input);
  const { nextDate, ...values } = input;
  const [row] = await withRoom(ctx, "recurring", 1, (tx) =>
    tx.insert(recurring).values({ ...values, ...checked, userId: ctx.userId, startDate: nextDate }).returning({ id: recurring.id }));
  if (input.autopay) await registerDue(ctx, row.id);
  return row.id;
}

export async function updateRecurring(ctx: Ctx, id: string, input: RecurringInput): Promise<void> {
  const { db, userId } = ctx;
  const checked = await validate(ctx, input);
  const [rule] = await db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!rule) throw new UserError("Esse fixo não existe mais.");
  // Cada tipo registra num lugar: se um virasse o outro, a mesma data poderia ser confirmada duas vezes.
  if ((rule.kind === "investment") !== (input.kind === "investment")) throw new UserError("Um investimento fixo não vira gasto nem receita, nem o contrário. Crie um novo.");
  const { nextDate, ...values } = input;
  // Mudar a data ou a frequência vale daqui para a frente. Mexer no início da
  // regra sem isso faria surgirem cobranças em meses que já passaram.
  const expected = (await nextOpen(ctx, [rule])).get(id);
  const rescheduled = input.frequency !== rule.frequency || nextDate !== expected;
  await db
    .update(recurring)
    .set({ ...values, ...checked, startDate: rescheduled ? nextDate : rule.startDate })
    .where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (input.autopay) await registerDue(ctx, id);
}

/** Ao retomar, o tempo pausado não vira cobrança: as datas perdidas são puladas. */
export async function setRecurringPaused(ctx: Ctx, id: string, paused: boolean): Promise<void> {
  const { db, userId, today } = ctx;
  const [rule] = await db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!rule) throw new UserError("Esse fixo não existe mais.");
  if (!paused && rule.paused) {
    const settled = await settledOccurrences(ctx, rule.startDate, today);
    const missed = occurrencesBetween(rule, rule.startDate, addDays(today, -1)).filter((date) => !settled.has(occurrenceKey(id, date)));
    if (missed.length) {
      await withRoom(ctx, "recurringSkip", missed.length, (tx) => tx.insert(recurringSkip).values(missed.map((occurrenceDate) => ({ userId, recurringId: id, occurrenceDate }))).onConflictDoNothing());
    }
  }
  await db.update(recurring).set({ paused }).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!paused && rule.autopay) await registerDue(ctx, id);
}

/** O histórico fica: só deixa de gerar novas cobranças. */
export const deleteRecurring = (ctx: Ctx, id: string): Promise<void> => ctx.db.transaction((tx) => dropRules({ ...ctx, db: tx }, [id]));

/** Solta o que as regras já registraram antes de apagá-las. Rode dentro de uma transação do banco. */
export async function dropRules({ db, userId }: Ctx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  for (const table of [transaction, investmentEntry]) {
    await db.update(table).set({ recurringId: null, occurrenceDate: null }).where(and(eq(table.userId, userId), inArray(table.recurringId, ids)));
  }
  await db.delete(recurring).where(and(eq(recurring.userId, userId), inArray(recurring.id, ids)));
}

/** Os fixos de um período, com o que já foi pago e por quanto: alimenta o calendário. */
export async function recurringCalendar(ctx: Ctx, from: IsoDate, to: IsoDate) {
  const { db, userId } = ctx;
  const [rules, payments, deposits, skipped] = await Promise.all([
    listRecurring(ctx),
    db
      .select({ id: transaction.recurringId, date: transaction.occurrenceDate, amount: transaction.amount, paid: transaction.paid })
      .from(transaction)
      .where(and(eq(transaction.userId, userId), isNotNull(transaction.recurringId), between(transaction.occurrenceDate, from, to))),
    db
      .select({ id: investmentEntry.recurringId, date: investmentEntry.occurrenceDate, amount: investmentEntry.amount })
      .from(investmentEntry)
      .where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.recurringId), between(investmentEntry.occurrenceDate, from, to))),
    db
      .select({ id: recurringSkip.recurringId, date: recurringSkip.occurrenceDate })
      .from(recurringSkip)
      .where(and(eq(recurringSkip.userId, userId), between(recurringSkip.occurrenceDate, from, to))),
  ]);
  const made = [...payments, ...deposits.map((row) => ({ ...row, paid: true }))];
  const skips = new Set(skipped.map((s) => occurrenceKey(s.id, s.date)));
  return rules
    .flatMap((rule) => {
      // O que já foi pago continua no dia dele, mesmo que depois o fixo tenha mudado ou parado.
      const registered = new Map(made.filter((row) => row.id === rule.id).map((row) => [row.date!, row]));
      const expected = rule.paused ? [] : occurrencesBetween(rule, from, to).filter((date) => !skips.has(occurrenceKey(rule.id, date)));
      return [...new Set([...registered.keys(), ...expected])].map((date) => {
        const row = registered.get(date);
        return { rule, date, amount: row?.amount ?? rule.amount, done: row?.paid ?? false };
      });
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
