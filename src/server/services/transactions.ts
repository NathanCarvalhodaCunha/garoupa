import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from "drizzle-orm";
import { buildInstallments, invoiceMonthFor } from "../../domain/cards";
import { addDays, firstDay, isIsoDate, minDate, monthOf, shiftMonth, type IsoDate, type MonthKey } from "../../domain/dates";
import type { Cents } from "../../domain/money";
import { occurrencesBetween } from "../../domain/recurrence";
import { depositEntry } from "../../domain/ledger";
import { normalize } from "../../domain/text";
import type { EntryKind, LedgerEntry, Method } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { category, investment, investmentEntry, recurring, recurringSkip, transaction } from "../db/schema";
import { depositOf, fixedDeposits, loadCards, loadLedger, toLedgerTransaction } from "./ledger";
import { ensureRoom, withRoom } from "./limits";
import { cardOf, getWallet, invoiceToPay } from "./wallets";

export interface TransactionInput {
  kind: EntryKind;
  description: string;
  /** Valor total; dividido quando há parcelas. */
  amount: Cents;
  date: IsoDate;
  walletId: string;
  categoryId: string | null;
  method: Method;
  paid: boolean;
  installments: number;
  /** Só no cartão: joga a compra para outra fatura. */
  invoiceMonth: MonthKey | null;
  notes: string | null;
}

/** Garante que a categoria é da pessoa e do tipo certo. */
async function checkCategory({ db, userId }: Ctx, categoryId: string | null, kind: EntryKind): Promise<void> {
  if (!categoryId) return;
  const [row] = await db
    .select({ kind: category.kind })
    .from(category)
    .where(and(eq(category.userId, userId), eq(category.id, categoryId)));
  if (!row || row.kind !== kind) throw new UserError("Escolha uma categoria da lista.", "categoryId");
}

async function getTransaction({ db, userId }: Ctx, id: string) {
  const [row] = await db.select().from(transaction).where(and(eq(transaction.userId, userId), eq(transaction.id, id)));
  if (!row) throw new UserError("Essa transação não existe mais.");
  return row;
}

export async function createTransaction(ctx: Ctx, input: TransactionInput): Promise<string[]> {
  const { userId, today } = ctx;
  await checkCategory(ctx, input.categoryId, input.kind);
  const card = cardOf(await getWallet(ctx, input.walletId));
  const count = input.kind === "expense" ? input.installments : 1;
  if (input.amount < count) throw new UserError("O valor é menor que o número de parcelas.", "amount");

  const group = count > 1 ? crypto.randomUUID() : null;
  const parts = buildInstallments({ total: input.amount, count, firstDate: input.date, card });
  const rows = parts.map((part) => ({
    userId,
    kind: input.kind,
    description: input.description,
    amount: part.amount,
    date: part.date,
    walletId: input.walletId,
    categoryId: input.categoryId,
    method: card ? ("credit" as const) : input.method,
    // Fora do cartão só a primeira parcela pode nascer paga, e o futuro nunca está pago.
    paid: card ? true : part.number === 1 && input.date <= today ? input.paid : false,
    invoiceMonth: count === 1 && card && input.invoiceMonth ? input.invoiceMonth : part.invoiceMonth,
    installmentGroup: group,
    installmentNumber: group ? part.number : null,
    installmentCount: group ? count : null,
    notes: input.notes,
  }));
  const created = await withRoom(ctx, "transaction", rows.length, (tx) => tx.insert(transaction).values(rows).returning({ id: transaction.id }));
  return created.map((row) => row.id);
}

/** Edita uma transação. Em compras parceladas, nome e categoria mudam em todas as parcelas. */
export async function updateTransaction(ctx: Ctx, id: string, input: TransactionInput): Promise<void> {
  const { db, userId, today } = ctx;
  const current = await getTransaction(ctx, id);
  if (current.kind === "transfer") throw new UserError("Transferências são editadas em Contas.");
  await checkCategory(ctx, input.categoryId, input.kind);
  const card = cardOf(await getWallet(ctx, input.walletId));

  let invoiceMonth: MonthKey | null = null;
  if (card) {
    const moved = current.date !== input.date || current.walletId !== input.walletId;
    invoiceMonth = input.invoiceMonth ?? (moved || !current.invoiceMonth ? invoiceMonthFor(input.date, card) : current.invoiceMonth);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(transaction)
      .set({
        kind: input.kind,
        description: input.description,
        amount: input.amount,
        date: input.date,
        walletId: input.walletId,
        categoryId: input.categoryId,
        method: card ? "credit" : input.method,
        paid: card ? true : input.paid && input.date <= today,
        invoiceMonth,
        notes: input.notes,
      })
      .where(and(eq(transaction.userId, userId), eq(transaction.id, id)));
    if (current.installmentGroup) {
      await tx
        .update(transaction)
        .set({ description: input.description, categoryId: input.categoryId })
        .where(and(eq(transaction.userId, userId), eq(transaction.installmentGroup, current.installmentGroup)));
    }
  });
}

export type DeleteScope = "one" | "following" | "all";
export type TransactionSnapshot = typeof transaction.$inferSelect;

/** Apaga e devolve o que foi apagado, para o "Desfazer". */
export async function deleteTransaction(ctx: Ctx, id: string, scope: DeleteScope = "one"): Promise<TransactionSnapshot[]> {
  const { db, userId } = ctx;
  const current = await getTransaction(ctx, id);
  const base = eq(transaction.userId, userId);
  const where =
    current.installmentGroup && scope !== "one"
      ? and(
          base,
          eq(transaction.installmentGroup, current.installmentGroup),
          scope === "following" ? sql`${transaction.installmentNumber} >= ${current.installmentNumber}` : undefined,
        )
      : and(base, eq(transaction.id, id));

  return db.transaction(async (tx) => {
    const removed = await tx.delete(transaction).where(where).returning();
    // Apagar um fixo já registrado não pode fazer ele voltar como previsto.
    const skips = removed
      .filter((row) => row.recurringId && row.occurrenceDate)
      .map((row) => ({ userId, recurringId: row.recurringId!, occurrenceDate: row.occurrenceDate! }));
    if (skips.length) await tx.insert(recurringSkip).values(skips).onConflictDoNothing();
    return removed;
  });
}

/**
 * O navegador não escolhe identificador. O da linha que volta sai do antigo e de quem a devolve: nunca
 * bate no de outra pessoa, e um segundo clique em "Desfazer" cai no mesmo e não duplica.
 */
const restoredId = (userId: string, id: string) => createHash("sha256").update(`${userId}:${id}`).digest("hex").slice(0, 32);

export async function restoreTransactions(ctx: Ctx, rows: TransactionSnapshot[]): Promise<void> {
  const { userId } = ctx;
  if (rows.length === 0) return;
  await withRoom(ctx, "transaction", rows.length, async (tx) => {
    // O dono vem da sessão, nunca do que o navegador mandou de volta.
    await tx.insert(transaction).values(rows.map((row) => ({ ...row, id: restoredId(userId, row.id), userId, createdAt: new Date(row.createdAt) }))).onConflictDoNothing();
    for (const row of rows) {
      if (!row.recurringId || !row.occurrenceDate) continue;
      await tx
        .delete(recurringSkip)
        .where(and(eq(recurringSkip.userId, userId), eq(recurringSkip.recurringId, row.recurringId), eq(recurringSkip.occurrenceDate, row.occurrenceDate)));
    }
  });
}

/** Marca como pago ou pendente. Pagar adiantado registra a data de hoje; ao desfazer, `date` devolve o vencimento. */
export async function setPaid(ctx: Ctx, id: string, paid: boolean, date?: IsoDate): Promise<void> {
  const { db, userId, today } = ctx;
  const current = await getTransaction(ctx, id);
  const when = date ?? current.date;
  await db
    .update(transaction)
    .set({ paid, date: paid ? minDate(when, today) : when })
    .where(and(eq(transaction.userId, userId), eq(transaction.id, id)));
}

/** Confirma um fixo previsto: ele vira transação de verdade ou, no investimento, uma aplicação. */
interface Occurrence {
  recurringId: string;
  date: IsoDate;
  amount?: Cents | null;
  paidOn?: IsoDate | null;
}

export async function confirmOccurrence(ctx: Ctx, input: Occurrence): Promise<string> {
  const { kind } = await getRule(ctx, input.recurringId);
  const id = await withRoom(ctx, kind === "investment" ? "investmentEntry" : "transaction", 1, (tx) => registerOccurrence({ ...ctx, db: tx }, input));
  if (!id) throw new UserError("Esse lançamento já estava confirmado.");
  return id;
}

/** Nulo quando outra aba ou aparelho confirmou antes. Quem chama confere se cabe. */
async function registerOccurrence(ctx: Ctx, input: Occurrence): Promise<string | null> {
  const { db, userId, today } = ctx;
  const rule = await getRule(ctx, input.recurringId);
  if (!isIsoDate(input.date) || occurrencesBetween(rule, input.date, input.date).length === 0) {
    throw new UserError("Essa data não faz parte deste fixo.");
  }
  const card = cardOf(await getWallet(ctx, rule.walletId));
  const date = card ? input.date : (input.paidOn ?? minDate(input.date, today));
  if (rule.kind === "investment") {
    if (date > today) throw new UserError("A data não pode ser no futuro.", "paidOn");
    const [deposit] = await db
      .insert(investmentEntry)
      .values(depositOf(rule, input.date, { amount: input.amount ?? rule.amount, date }))
      .onConflictDoNothing()
      .returning({ id: investmentEntry.id });
    return deposit?.id ?? null;
  }
  const [row] = await db
    .insert(transaction)
    .values({
      userId,
      kind: rule.kind,
      description: rule.description,
      amount: input.amount ?? rule.amount,
      date,
      walletId: rule.walletId,
      categoryId: rule.categoryId,
      method: rule.method,
      paid: true,
      invoiceMonth: card ? invoiceMonthFor(input.date, card) : null,
      recurringId: rule.id,
      occurrenceDate: input.date,
    })
    .onConflictDoNothing()
    .returning({ id: transaction.id });
  return row?.id ?? null;
}

export interface Settled {
  /** Já existiam e estavam pendentes. */
  paid: string[];
  /** Fixos previstos que viraram transação ou aplicação. */
  confirmed: string[];
}

/** O que está esperando confirmação, do último ano até `until`. Compra no cartão entra sozinha na fatura. */
export async function listPending(ctx: Ctx, until: IsoDate): Promise<LedgerEntry[]> {
  const entries = await loadLedger(ctx, firstDay(shiftMonth(monthOf(ctx.today), -12)), until);
  return entries.filter((e) => e.status === "pending" && !(e.onCard && e.transactionId)).reverse();
}

/** Contas e investimentos de meses que já acabaram e ninguém confirmou: ainda vão sair do dinheiro deste mês. */
export async function leftBehind(ctx: Ctx): Promise<LedgerEntry[]> {
  const pending = await listPending(ctx, addDays(firstDay(monthOf(ctx.today)), -1));
  return pending.filter((e) => e.kind !== "income" && !e.onCard);
}

/** Para quem ficou um tempo sem abrir: dá o que já venceu como pago na data. Com `keys`, só o que estava na tela. */
export async function settleAll(ctx: Ctx, keys?: string[]): Promise<Settled> {
  const asked = keys && new Set(keys);
  const pending = (await listPending(ctx, ctx.today)).filter((entry) => !asked || asked.has(entry.key));
  return ctx.db.transaction(async (tx) => {
    const inside = { ...ctx, db: tx };
    const expected = pending.filter((entry) => !entry.transactionId);
    const deposits = expected.filter((entry) => entry.kind === "investment").length;
    await ensureRoom(inside, "transaction", expected.length - deposits);
    await ensureRoom(inside, "investmentEntry", deposits);
    const settled: Settled = { paid: [], confirmed: [] };
    for (const entry of pending) {
      if (entry.transactionId) {
        await setPaid(inside, entry.transactionId, true);
        settled.paid.push(entry.transactionId);
      } else {
        const id = await registerOccurrence(inside, { recurringId: entry.recurringId!, date: entry.occurrenceDate! });
        if (id) settled.confirmed.push(id);
      }
    }
    return settled;
  });
}

export async function unsettle(ctx: Ctx, { paid, confirmed }: Settled): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (paid.length) await tx.update(transaction).set({ paid: false }).where(and(eq(transaction.userId, ctx.userId), inArray(transaction.id, paid)));
    await unconfirm({ ...ctx, db: tx }, confirmed);
  });
}

/** Desfaz uma confirmação, de transação ou de aplicação: volta a ser previsto. */
export const unconfirmOccurrence = (ctx: Ctx, id: string): Promise<void> => ctx.db.transaction((tx) => unconfirm({ ...ctx, db: tx }, [id]));

/**
 * Apagado o registro, o fixo volta a prever a data. Se ele mudou de dia, parou ou registra
 * sozinho, não é isso que acontece: o lançamento sumiria, ou voltaria pago na próxima visita.
 */
async function unconfirm({ db, userId, today }: Ctx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const rules = new Map((await db.select().from(recurring).where(eq(recurring.userId, userId))).map((rule) => [rule.id, rule]));
  const comesBack = (id: string, date: IsoDate) => {
    const rule = rules.get(id)!;
    return !rule.paused && !(rule.autopay && date <= today) && occurrencesBetween(rule, date, date).length > 0;
  };
  for (const table of [transaction, investmentEntry]) {
    const where = and(eq(table.userId, userId), inArray(table.id, ids), isNotNull(table.recurringId));
    const rows = await db.select({ rule: table.recurringId, date: table.occurrenceDate }).from(table).where(where);
    if (!rows.every((row) => comesBack(row.rule!, row.date!))) {
      throw new UserError(`Este fixo mudou, está pausado ou é registrado sozinho, e por isso não volta para pendente. Para tirar só este, exclua ${table === transaction ? "o lançamento" : "a aplicação em Investimentos"}.`);
    }
    await db.delete(table).where(where);
  }
}

export async function skipOccurrence(ctx: Ctx, recurringId: string, date: IsoDate): Promise<void> {
  const rule = await getRule(ctx, recurringId);
  if (!isIsoDate(date) || occurrencesBetween(rule, date, date).length === 0) throw new UserError("Essa data não faz parte deste fixo.");
  await withRoom(ctx, "recurringSkip", 1, (tx) => tx.insert(recurringSkip).values({ userId: ctx.userId, recurringId, occurrenceDate: date }).onConflictDoNothing());
}

export async function unskipOccurrence({ db, userId }: Ctx, recurringId: string, date: IsoDate): Promise<void> {
  await db
    .delete(recurringSkip)
    .where(and(eq(recurringSkip.userId, userId), eq(recurringSkip.recurringId, recurringId), eq(recurringSkip.occurrenceDate, date)));
}

async function getRule({ db, userId }: Ctx, id: string) {
  const [rule] = await db.select().from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, id)));
  if (!rule) throw new UserError("Esse fixo não existe mais.");
  return rule;
}

/* ───────────── Transferências e pagamento de fatura ───────────── */

export interface TransferInput {
  fromWalletId: string;
  toWalletId: string;
  amount: Cents;
  date: IsoDate;
  description: string | null;
  invoiceMonth: MonthKey | null;
}

export interface TransferView extends Omit<TransferInput, "fromWalletId" | "description"> {
  id: string;
  walletId: string;
  description: string;
}

export async function saveTransfer(ctx: Ctx, id: string | null, input: TransferInput): Promise<string> {
  const { db, userId } = ctx;
  if (input.fromWalletId === input.toWalletId) throw new UserError("Escolha duas contas diferentes.", "toWalletId");
  const [from, to] = await Promise.all([getWallet(ctx, input.fromWalletId), getWallet(ctx, input.toWalletId)]);
  if (from.kind === "credit_card") throw new UserError("Não dá para transferir a partir de um cartão de crédito.", "fromWalletId");
  const cycle = cardOf(to);
  const current = id ? await getTransaction(ctx, id) : null;
  if (current && current.kind !== "transfer") throw new UserError("Isso não é uma transferência.");
  // Ao corrigir um pagamento ele continua na mesma fatura; se não, cobriria a si mesmo.
  const kept = current?.toWalletId === to.id ? current.invoiceMonth : null;
  const invoiceMonth = cycle ? (input.invoiceMonth ?? kept ?? (await invoiceToPay(ctx, { id: to.id, cycle }))) : null;
  const values = {
    description: input.description || (cycle ? `Fatura ${to.name}` : `${from.name} para ${to.name}`),
    amount: input.amount,
    date: input.date,
    walletId: from.id,
    toWalletId: to.id,
    invoiceMonth,
  };
  if (current) {
    await db.update(transaction).set(values).where(and(eq(transaction.userId, userId), eq(transaction.id, current.id)));
    return current.id;
  }
  const [row] = await withRoom(ctx, "transaction", 1, (tx) =>
    tx.insert(transaction).values({ ...values, userId, kind: "transfer", method: "transfer", paid: true }).returning({ id: transaction.id }));
  return row.id;
}

export async function listTransfers(
  { db, userId }: Ctx,
  options: { walletId?: string; from?: IsoDate; to?: IsoDate; text?: string; limit?: number } = {},
): Promise<TransferView[]> {
  const rows = await db
    .select()
    .from(transaction)
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.kind, "transfer"),
        options.walletId ? sql`${options.walletId} in (${transaction.walletId}, ${transaction.toWalletId})` : undefined,
        options.from ? gte(transaction.date, options.from) : undefined,
        options.to ? lte(transaction.date, options.to) : undefined,
        options.text ? contains(transaction.description, options.text) : undefined,
      ),
    )
    .orderBy(desc(transaction.date), desc(transaction.createdAt))
    .limit(options.limit ?? 200);
  return rows.map(({ id, description, amount, date, walletId, toWalletId, invoiceMonth }) => ({ id, description, amount, date, walletId, toWalletId: toWalletId!, invoiceMonth }));
}

/* ───────────── Busca e histórico ───────────── */

const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüç";
const PLAIN = "aaaaaeeeeiiiiooooouuuuc";

/** Contém o texto, sem ligar para acento nem maiúscula. */
const contains = (column: typeof transaction.description | typeof investment.name, text: string) =>
  sql`translate(lower(${column}), ${ACCENTED}, ${PLAIN}) like ${`%${normalize(text).replace(/[\\%_]/g, "\\$&")}%`}`;

/** Procura pela descrição em todos os meses. */
export async function searchTransactions(ctx: Ctx, text: string): Promise<LedgerEntry[]> {
  const { db, userId, today } = ctx;
  const [rows, deposits, cards] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.userId, userId), ne(transaction.kind, "transfer"), contains(transaction.description, text)))
      .orderBy(desc(transaction.date))
      .limit(200),
    fixedDeposits(ctx, contains(investment.name, text)),
    loadCards(ctx),
  ]);
  const found = rows.map(toLedgerTransaction).map((t): LedgerEntry => {
    const { paid, ...rest } = t;
    const onCard = cards.has(t.walletId);
    return { ...rest, notes: t.notes ?? null, key: t.id, transactionId: t.id, depositId: null, onCard, status: (onCard ? t.date <= today : paid) ? "done" : "pending" };
  });
  return [...found, ...deposits.map(depositEntry)].sort((a, b) => b.date.localeCompare(a.date));
}

/** Última categoria usada para cada descrição: é assim que o sistema aprende. */
export async function categoryHistory({ db, userId }: Ctx): Promise<Map<string, string>> {
  const rows = await db
    .select({ kind: transaction.kind, description: transaction.description, categoryId: transaction.categoryId })
    .from(transaction)
    .where(and(eq(transaction.userId, userId), ne(transaction.kind, "transfer"), isNotNull(transaction.categoryId)))
    .orderBy(desc(transaction.date), desc(transaction.createdAt))
    .limit(1500);
  const history = new Map<string, string>();
  for (const row of rows) {
    const key = `${row.kind}:${normalize(row.description)}`;
    if (!history.has(key)) history.set(key, row.categoryId!);
  }
  return history;
}

/* ───────────── Parcelamentos ───────────── */

export interface InstallmentPlan {
  groupId: string;
  description: string;
  categoryId: string | null;
  walletId: string;
  method: Method;
  total: Cents;
  paid: Cents;
  left: Cents;
  count: number;
  paidCount: number;
  items: Array<{ id: string; number: number; amount: Cents; date: IsoDate; done: boolean; invoiceMonth: MonthKey | null; notes: string | null }>;
}

export async function listInstallmentPlans(ctx: Ctx): Promise<InstallmentPlan[]> {
  const { db, userId, today } = ctx;
  const [rows, cards] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.userId, userId), isNotNull(transaction.installmentGroup)))
      .orderBy(transaction.installmentNumber),
    loadCards(ctx),
  ]);
  const plans = new Map<string, InstallmentPlan>();
  for (const row of rows) {
    const groupId = row.installmentGroup!;
    const done = cards.has(row.walletId) ? row.date <= today : row.paid;
    let plan = plans.get(groupId);
    if (!plan) {
      plan = {
        groupId, description: row.description, categoryId: row.categoryId, walletId: row.walletId, method: row.method,
        total: 0, paid: 0, left: 0, count: row.installmentCount!, paidCount: 0, items: [],
      };
      plans.set(groupId, plan);
    }
    plan.total += row.amount;
    if (done) {
      plan.paid += row.amount;
      plan.paidCount++;
    } else plan.left += row.amount;
    plan.items.push({ id: row.id, number: row.installmentNumber!, amount: row.amount, date: row.date, done, invoiceMonth: row.invoiceMonth, notes: row.notes });
  }
  // Em aberto primeiro, pela próxima parcela; quitados no fim.
  const next = (plan: InstallmentPlan) => plan.items.find((i) => !i.done)?.date ?? "9999";
  return [...plans.values()].sort((a, b) => next(a).localeCompare(next(b)) || b.items[0].date.localeCompare(a.items[0].date));
}
