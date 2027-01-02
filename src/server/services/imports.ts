import { and, between, eq, gte, inArray, isNotNull, lte, or } from "drizzle-orm";
import { invoiceMonthFor, invoicePeriod } from "../../domain/cards";
import { suggestCategory } from "../../domain/categories";
import { addDays, addMonths, formatDate, maxDate, minDate, type IsoDate, type MonthKey } from "../../domain/dates";
import { dateInInvoice, looksLikeInvoicePayment, matchRows, type RowMatch } from "../../domain/import/match";
import type { ImportedRow } from "../../domain/import/types";
import { occurrencesBetween } from "../../domain/recurrence";
import type { EntryKind } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { inBatches } from "../db/batches";
import { investment, investmentEntry, recurring, transaction } from "../db/schema";
import { listCategories } from "./categories";
import { depositOf, loadLedger } from "./ledger";
import { ensureRoom } from "./limits";
import { categoryHistory } from "./transactions";
import { cardOf, getWallet, invoiceToPay, listWallets } from "./wallets";

export interface PreviewRow {
  key: string;
  match: RowMatch;
  categoryId: string | null;
  /** A linha parece dinheiro indo ou vindo desta outra conta. */
  otherWalletId: string | null;
}

/** Os fixos são procurados em todo o período do arquivo. Sem um limite, duas datas distantes custariam um século deles. */
const MAX_YEARS = 10;

/** Olha o extrato contra o que já existe, sem gravar nada. */
export async function previewImport(ctx: Ctx, walletId: string, rows: ImportedRow[]): Promise<PreviewRow[]> {
  const { db, userId } = ctx;
  const wallet = await getWallet(ctx, walletId);
  const onCard = wallet.kind === "credit_card";
  const first = rows.reduce((min, r) => minDate(min, r.date), rows[0].date);
  const last = rows.reduce((max, r) => maxDate(max, r.date), rows[0].date);
  if (last > addMonths(first, MAX_YEARS * 12)) {
    throw new UserError(`Este arquivo vai de ${formatDate(first)} a ${formatDate(last)}. Dá para importar até ${MAX_YEARS} anos por vez. Baixe um período menor.`);
  }
  const from = addDays(first, -12);
  const until = addDays(last, 12);
  const mine = or(eq(transaction.walletId, walletId), eq(transaction.toWalletId, walletId));
  const [near, keyed, invested, ledger, categories, learned, wallets] = await Promise.all([
    db.select().from(transaction).where(and(eq(transaction.userId, userId), mine, gte(transaction.date, from), lte(transaction.date, until))),
    db.select().from(transaction).where(and(eq(transaction.userId, userId), mine, isNotNull(transaction.importKey), inArray(transaction.importKey, rows.map((r) => r.key)))),
    db
      .select({ id: investmentEntry.id, kind: investmentEntry.kind, amount: investmentEntry.amount, date: investmentEntry.date, description: investment.name })
      .from(investmentEntry)
      .innerJoin(investment, and(eq(investment.userId, investmentEntry.userId), eq(investment.id, investmentEntry.investmentId)))
      .where(and(eq(investmentEntry.userId, userId), eq(investmentEntry.walletId, walletId), between(investmentEntry.date, from, until))),
    loadLedger(ctx, from, until),
    listCategories(ctx),
    categoryHistory(ctx),
    listWallets(ctx),
  ]);
  const known = [...new Map([...near, ...keyed].map((t) => [t.id, t])).values()].map((t) => ({
    id: t.id, description: t.description, date: t.date, importKey: t.importKey,
    effect: t.kind === "income" || (t.kind === "transfer" && t.toWalletId === walletId) ? t.amount : -t.amount,
  }));
  // A aplicação já anotada em Investimentos também aparece no extrato: sem isto, entraria de novo como gasto.
  const moved = invested.map((e) => ({ id: e.id, description: e.description, date: e.date, importKey: null, effect: e.kind === "withdrawal" ? e.amount : -e.amount }));
  const expected = ledger
    .filter((e) => !e.transactionId && !e.depositId && e.recurringId && e.walletId === walletId)
    // Para o banco, aplicar é dinheiro que sai, como num gasto.
    .map((e) => ({ recurringId: e.recurringId!, date: e.occurrenceDate ?? e.date, kind: e.kind === "investment" ? ("expense" as const) : e.kind, description: e.description, amount: e.amount }));
  const matches = matchRows(rows, [...known, ...moved], expected);

  const cards = wallets.filter((w) => w.card);
  const accounts = wallets.filter((w) => !w.card);
  const payer = accounts.find((w) => w.kind === "checking") ?? accounts[0];
  return rows.map((row, i) => {
    const payment = looksLikeInvoicePayment(row.description, onCard) && (onCard ? row.amount > 0 : row.amount < 0);
    const other = !payment ? null : onCard ? payer : cards.length === 1 ? cards[0] : cards.find((c) => row.description.toLowerCase().includes(c.name.toLowerCase()));
    const kind: EntryKind = row.amount < 0 ? "expense" : "income";
    return { key: row.key, match: matches[i], categoryId: other ? null : suggestCategory(row.description, kind, categories, learned), otherWalletId: other?.id ?? null };
  });
}

export interface ImportRow extends ImportedRow {
  categoryId: string | null;
  otherWalletId: string | null;
  /** Confirma esta ocorrência de um fixo em vez de criar um lançamento solto. */
  fixed: { recurringId: string; date: IsoDate } | null;
}

/** Grava as linhas escolhidas de uma vez: ou entram todas, ou nenhuma. */
export async function importRows(ctx: Ctx, walletId: string, rows: ImportRow[], invoiceMonth: MonthKey | null): Promise<{ ids: string[]; repeated: number }> {
  const { db, userId, today } = ctx;
  const wallet = await getWallet(ctx, walletId);
  const card = cardOf(wallet);
  const ruleIds = [...new Set(rows.flatMap((r) => (r.fixed ? [r.fixed.recurringId] : [])))];
  const [wallets, categories, rules] = await Promise.all([
    listWallets(ctx),
    listCategories(ctx),
    ruleIds.length ? db.select().from(recurring).where(and(eq(recurring.userId, userId), inArray(recurring.id, ruleIds))) : [],
  ]);
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  const period = card && invoiceMonth ? invoicePeriod(invoiceMonth, card) : null;
  const payments = new Map<string, MonthKey>();
  const values: Array<typeof transaction.$inferInsert> = [];
  const deposits: Array<typeof investmentEntry.$inferInsert> = [];

  for (const row of rows) {
    const amount = Math.abs(row.amount);
    const kind: EntryKind = row.amount < 0 ? "expense" : "income";
    const shared = { userId, amount, importKey: row.key, description: row.description };

    if (row.otherWalletId) {
      const other = wallets.find((w) => w.id === row.otherWalletId);
      if (!other || other.id === walletId) throw new UserError("Escolha outra conta da lista.");
      const [from, to] = row.amount < 0 ? [wallet, other] : [other, wallet];
      if (from.kind === "credit_card") throw new UserError("Não dá para transferir a partir de um cartão de crédito.");
      const target = to.id === walletId ? card : other.card;
      if (target && !payments.has(to.id)) payments.set(to.id, await invoiceToPay(ctx, { id: to.id, cycle: target }));
      values.push({ ...shared, kind: "transfer", method: "transfer", paid: true, date: row.date, walletId: from.id, toWalletId: to.id, invoiceMonth: payments.get(to.id) ?? null });
      continue;
    }

    const date = period ? dateInInvoice(row.date, period) : row.date;
    const invoice = card ? (invoiceMonth ?? invoiceMonthFor(date, card)) : null;
    if (row.fixed) {
      const rule = rules.find((r) => r.id === row.fixed!.recurringId);
      if (!rule || rule.walletId !== walletId || occurrencesBetween(rule, row.fixed.date, row.fixed.date).length === 0) throw new UserError("Um dos fixos mudou enquanto você conferia. Abra o arquivo de novo.");
      if (rule.kind === "investment") {
        deposits.push(depositOf(rule, row.fixed.date, { amount, date: minDate(date, today) }));
        continue;
      }
      values.push({ ...shared, kind: rule.kind, description: rule.description, method: rule.method, categoryId: rule.categoryId, paid: true, date, walletId, invoiceMonth: invoice, recurringId: rule.id, occurrenceDate: row.fixed.date });
      continue;
    }
    values.push({
      ...shared, kind, date, walletId, invoiceMonth: invoice,
      method: card ? "credit" : /\bpix\b/i.test(row.description) ? "pix" : /boleto/i.test(row.description) ? "boleto" : /\bt[eo]d\b|transf/i.test(row.description) ? "transfer" : wallet.kind === "cash" ? "cash" : wallet.kind === "benefit" ? "benefit" : "debit",
      paid: card !== null || date <= today,
      categoryId: row.categoryId && kinds.get(row.categoryId) === kind ? row.categoryId : null,
    });
  }

  const ids = await db.transaction(async (tx) => {
    await ensureRoom({ db: tx, userId }, "transaction", values.length);
    await ensureRoom({ db: tx, userId }, "investmentEntry", deposits.length);
    const saved: string[] = [];
    for (let i = 0; i < values.length; i += 400) {
      saved.push(...(await tx.insert(transaction).values(values.slice(i, i + 400)).onConflictDoNothing().returning({ id: transaction.id })).map((r) => r.id));
    }
    for (const part of inBatches(deposits)) {
      saved.push(...(await tx.insert(investmentEntry).values(part).onConflictDoNothing().returning({ id: investmentEntry.id })).map((r) => r.id));
    }
    return saved;
  });
  return { ids, repeated: values.length + deposits.length - ids.length };
}

/** Desfaz uma importação recém-feita. Fixos confirmados por ela voltam a esperar. */
export async function undoImport({ db, userId }: Ctx, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return db.transaction(async (tx) => {
    const gone = await tx.delete(transaction).where(and(eq(transaction.userId, userId), isNotNull(transaction.importKey), inArray(transaction.id, ids))).returning({ id: transaction.id });
    const back = await tx.delete(investmentEntry).where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.recurringId), inArray(investmentEntry.id, ids))).returning({ id: investmentEntry.id });
    return gone.length + back.length;
  });
}
