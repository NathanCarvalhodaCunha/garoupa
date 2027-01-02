import { and, asc, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { invoicePeriod, invoiceStatus, openInvoiceMonth, type CardCycle, type InvoicePeriod, type InvoiceStatus } from "../../domain/cards";
import { shiftMonth, type MonthKey } from "../../domain/dates";
import type { Cents } from "../../domain/money";
import type { Note, WalletKind } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { investmentEntry, recurring, transaction, wallet } from "../db/schema";
import { withRoom } from "./limits";

export interface WalletView {
  id: string;
  name: string;
  kind: WalletKind;
  color: Note;
  /** Saldo hoje. No cartão é negativo: quanto ainda falta pagar, com as parcelas futuras. */
  balance: Cents;
  creditLimit: Cents | null;
  card: CardCycle | null;
  archived: boolean;
}

/**
 * Movimentos que mexem no saldo até `until`. Uma compra parcelada no cartão vira
 * dívida inteira no dia da compra, não um pouco por mês.
 */
export const bookedMovements = ({ db, userId }: Ctx) => {
  const t = transaction;
  return db.$with("movements").as(
    db
      .select({
        kind: t.kind,
        amount: t.amount,
        walletId: t.walletId,
        toWalletId: t.toWalletId,
        paid: t.paid,
        onCard: sql<boolean>`${wallet.kind} = 'credit_card'`.as("on_card"),
        bookedOn: sql<string>`case when ${t.installmentGroup} is null or ${wallet.kind} <> 'credit_card' then ${t.date} else min(${t.date}) over (partition by ${t.installmentGroup}) end`.as("booked_on"),
      })
      .from(t)
      .innerJoin(wallet, and(eq(wallet.userId, t.userId), eq(wallet.id, t.walletId)))
      .where(eq(t.userId, userId)),
  );
};

export async function listWallets(ctx: Ctx, options: { archived?: boolean } = {}): Promise<WalletView[]> {
  const { db, userId, today } = ctx;
  const moves = bookedMovements(ctx);
  const flows = db.$with("flows").as(
    db
      .select({
        walletId: wallet.id,
        total: sql<number>`sum(case
          when ${moves.kind} = 'income' then ${moves.amount}
          when ${moves.kind} = 'expense' then -${moves.amount}
          when ${moves.walletId} = ${wallet.id} then -${moves.amount}
          else ${moves.amount} end)`.as("flow_total"),
      })
      .from(moves)
      .innerJoin(wallet, and(eq(wallet.userId, userId), or(eq(wallet.id, moves.walletId), eq(wallet.id, moves.toWalletId))))
      .where(and(lte(moves.bookedOn, today), or(eq(moves.paid, true), eq(moves.onCard, true))))
      .groupBy(wallet.id),
  );
  const invested = db.$with("invested").as(
    db
      .select({
        walletId: investmentEntry.walletId,
        total: sql<number>`sum(case ${investmentEntry.kind} when 'deposit' then -${investmentEntry.amount} when 'withdrawal' then ${investmentEntry.amount} else 0 end)`.as("invested_total"),
      })
      .from(investmentEntry)
      .where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.walletId)))
      .groupBy(investmentEntry.walletId),
  );
  const rows = await db
    .with(moves, flows, invested)
    .select({
      wallet,
      balance: sql<string>`${wallet.openingBalance} + coalesce(${flows.total}, 0) + coalesce(${invested.total}, 0)`,
    })
    .from(wallet)
    .leftJoin(flows, eq(flows.walletId, wallet.id))
    .leftJoin(invested, eq(invested.walletId, wallet.id))
    .where(and(eq(wallet.userId, userId), options.archived ? undefined : isNull(wallet.archivedAt)))
    .orderBy(sql`${wallet.kind} = 'credit_card'`, asc(wallet.createdAt), asc(wallet.id));

  return rows.map(({ wallet: w, balance }) => ({
    id: w.id,
    name: w.name,
    kind: w.kind,
    color: w.color,
    balance: Number(balance),
    creditLimit: w.creditLimit,
    card: w.kind === "credit_card" ? { closingDay: w.closingDay!, dueDay: w.dueDay! } : null,
    archived: w.archivedAt !== null,
  }));
}

export async function getWallet({ db, userId }: Ctx, walletId: string) {
  const [row] = await db.select().from(wallet).where(and(eq(wallet.userId, userId), eq(wallet.id, walletId)));
  if (!row) throw new UserError("Essa conta não existe mais.", "walletId");
  return row;
}

export const cardOf = (row: { kind: WalletKind; closingDay: number | null; dueDay: number | null }): CardCycle | null =>
  row.kind === "credit_card" ? { closingDay: row.closingDay!, dueDay: row.dueDay! } : null;

export interface WalletInput {
  name: string;
  kind: WalletKind;
  color: Note;
  /** Saldo atual informado pela pessoa; o inicial é calculado a partir dele. */
  balance: Cents | null;
  creditLimit: Cents | null;
  closingDay: number | null;
  dueDay: number | null;
}

export async function saveWallet(ctx: Ctx, id: string | null, input: WalletInput): Promise<string> {
  const { db, userId } = ctx;
  const isCard = input.kind === "credit_card";
  if (isCard && !input.closingDay) throw new UserError("Diga em que dia a fatura fecha.", "closingDay");
  if (isCard && !input.dueDay) throw new UserError("Diga em que dia a fatura vence.", "dueDay");
  const values = {
    name: input.name,
    color: input.color,
    creditLimit: isCard ? input.creditLimit : null,
    closingDay: isCard ? input.closingDay : null,
    dueDay: isCard ? input.dueDay : null,
  };

  if (!id) {
    const [row] = await withRoom(ctx, "wallet", 1, (tx) =>
      tx.insert(wallet).values({ ...values, userId, kind: input.kind, openingBalance: isCard ? 0 : (input.balance ?? 0) }).returning({ id: wallet.id }));
    return row.id;
  }

  const current = await getWallet(ctx, id);
  if ((current.kind === "credit_card") !== isCard) {
    throw new UserError("Um cartão não pode virar conta, nem o contrário. Crie um novo.", "kind");
  }
  let openingBalance = current.openingBalance;
  if (!isCard && input.balance !== null) {
    const view = (await listWallets(ctx, { archived: true })).find((w) => w.id === id)!;
    openingBalance += input.balance - view.balance;
  }
  await db.update(wallet).set({ ...values, kind: input.kind, openingBalance }).where(and(eq(wallet.userId, userId), eq(wallet.id, id)));
  return id;
}

/** Conta sem uso é apagada; com histórico, só sai da lista. */
export async function removeWallet(ctx: Ctx, id: string): Promise<"deleted" | "archived"> {
  const { db, userId } = ctx;
  await getWallet(ctx, id);
  const [active] = await db
    .select({ id: recurring.id })
    .from(recurring)
    .where(and(eq(recurring.userId, userId), eq(recurring.walletId, id), eq(recurring.paused, false)))
    .limit(1);
  if (active) throw new UserError("Há fixos nesta conta. Mude-os de conta antes de remover.");

  const [used] = await db
    .select({ id: transaction.id })
    .from(transaction)
    .where(and(eq(transaction.userId, userId), or(eq(transaction.walletId, id), eq(transaction.toWalletId, id))))
    .limit(1);
  const [entry] = await db
    .select({ id: investmentEntry.id })
    .from(investmentEntry)
    .where(and(eq(investmentEntry.userId, userId), eq(investmentEntry.walletId, id)))
    .limit(1);
  const [paused] = await db
    .select({ id: recurring.id })
    .from(recurring)
    .where(and(eq(recurring.userId, userId), eq(recurring.walletId, id)))
    .limit(1);
  const where = and(eq(wallet.userId, userId), eq(wallet.id, id));
  if (used || entry || paused) {
    await db.update(wallet).set({ archivedAt: new Date() }).where(where);
    return "archived";
  }
  await db.delete(wallet).where(where);
  return "deleted";
}

export async function restoreWallet(ctx: Ctx, id: string): Promise<void> {
  await getWallet(ctx, id);
  await ctx.db.update(wallet).set({ archivedAt: null }).where(and(eq(wallet.userId, ctx.userId), eq(wallet.id, id)));
}

/* ───────────── Faturas ───────────── */

export interface InvoiceView {
  period: InvoicePeriod;
  total: Cents;
  paid: Cents;
  left: Cents;
  status: InvoiceStatus;
}

/** Faturas de um cartão: as que têm movimento, a aberta agora e a seguinte. */
export async function listInvoices(ctx: Ctx, card: { id: string; cycle: CardCycle }): Promise<InvoiceView[]> {
  const { db, userId, today } = ctx;
  const t = transaction;
  const rows = await db
    .select({
      month: t.invoiceMonth,
      total: sql<string>`coalesce(sum(case when ${t.kind} = 'expense' then ${t.amount} when ${t.kind} = 'income' then -${t.amount} else 0 end), 0)`,
      paid: sql<string>`coalesce(sum(case when ${t.kind} = 'transfer' then ${t.amount} else 0 end), 0)`,
    })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        isNotNull(t.invoiceMonth),
        or(and(eq(t.walletId, card.id), sql`${t.kind} <> 'transfer'`), and(eq(t.toWalletId, card.id), eq(t.paid, true))),
      ),
    )
    .groupBy(t.invoiceMonth);

  const totals = new Map(rows.map((r) => [r.month as MonthKey, { total: Number(r.total), paid: Number(r.paid) }]));
  const open = openInvoiceMonth(today, card.cycle);
  for (const month of [open, shiftMonth(open, 1)]) if (!totals.has(month)) totals.set(month, { total: 0, paid: 0 });

  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, { total, paid }]) => {
      const period = invoicePeriod(month, card.cycle);
      return { period, total, paid, left: Math.max(0, total - paid), status: invoiceStatus({ period, total, paid, today }) };
    });
}

/** Fatura que recebe um pagamento sem mês definido: a mais antiga em aberto. */
export async function invoiceToPay(ctx: Ctx, card: { id: string; cycle: CardCycle }): Promise<MonthKey> {
  const invoices = await listInvoices(ctx, card);
  return invoices.find((i) => i.left > 0)?.period.month ?? openInvoiceMonth(ctx.today, card.cycle);
}
