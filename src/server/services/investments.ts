import { and, asc, between, desc, eq, isNull } from "drizzle-orm";
import { formatDate, type IsoDate } from "../../domain/dates";
import {
  valuePosition, type Indexer, type InvestmentEntryKind, type InvestmentKind, type Position, type RateSeries, type RateTable,
} from "../../domain/investments";
import { formatMoney, type Cents } from "../../domain/money";
import { UserError, type Ctx } from "../context";
import { goal, investment, investmentEntry, recurring, recurringSkip } from "../db/schema";
import { withRoom } from "./limits";
import { loadRates, type RateFetcher } from "./rates";
import { dropRules } from "./recurring";
import { getWallet } from "./wallets";

export interface InvestmentView {
  id: string;
  name: string;
  institution: string | null;
  kind: InvestmentKind;
  indexer: Indexer;
  rate: number;
  maturity: IsoDate | null;
  position: Position;
  entries: Array<{ id: string; kind: InvestmentEntryKind; amount: Cents; date: IsoDate; walletId: string | null }>;
  /** Última vez que a pessoa informou o valor, nos que não têm cálculo automático. */
  valuedOn: IsoDate | null;
}

const SERIES: Partial<Record<Indexer, RateSeries>> = { cdi: "cdi", selic: "selic", ipca: "ipca", savings: "savings" };

export async function listInvestments(
  ctx: Ctx,
  options: { fetcher?: RateFetcher } = {},
): Promise<{ positions: InvestmentView[]; rates: RateTable; ratesUpdated: boolean }> {
  const { db, userId, today } = ctx;
  const [rows, entries] = await Promise.all([
    db.select().from(investment).where(and(eq(investment.userId, userId), isNull(investment.archivedAt))).orderBy(asc(investment.createdAt)),
    db.select().from(investmentEntry).where(eq(investmentEntry.userId, userId)).orderBy(desc(investmentEntry.date), desc(investmentEntry.createdAt)),
  ]);

  const needs: Partial<Record<RateSeries, IsoDate>> = {};
  for (const row of rows) {
    const series = SERIES[row.indexer];
    if (!series) continue;
    for (const entry of entries) {
      if (entry.investmentId === row.id && (!needs[series] || entry.date < needs[series])) needs[series] = entry.date;
    }
  }
  const { rates, updated } = await loadRates(db, needs, today, options.fetcher);

  const positions = rows.map((row) => {
    const own = entries.filter((e) => e.investmentId === row.id);
    return {
      id: row.id,
      name: row.name,
      institution: row.institution,
      kind: row.kind,
      indexer: row.indexer,
      rate: row.rate,
      maturity: row.maturity,
      position: valuePosition(row, own, today, rates),
      entries: own.map(({ id, kind, amount, date, walletId }) => ({ id, kind, amount, date, walletId })),
      valuedOn: own.find((e) => e.kind === "valuation")?.date ?? null,
    };
  });
  return { positions, rates, ratesUpdated: updated };
}

export interface InvestmentMove {
  id: string;
  kind: "deposit" | "withdrawal";
  name: string;
  amount: Cents;
  date: IsoDate;
}

/** Aplicações e resgates avulsos que mexeram numa conta. Os que vêm de um fixo já estão no livro-caixa. */
export async function listInvestmentMoves(
  { db, userId }: Ctx,
  { walletId, from, to }: { walletId: string; from: IsoDate; to: IsoDate },
): Promise<InvestmentMove[]> {
  const rows = await db
    .select({ id: investmentEntry.id, kind: investmentEntry.kind, name: investment.name, amount: investmentEntry.amount, date: investmentEntry.date })
    .from(investmentEntry)
    .innerJoin(investment, and(eq(investment.userId, investmentEntry.userId), eq(investment.id, investmentEntry.investmentId)))
    .where(and(eq(investmentEntry.userId, userId), eq(investmentEntry.walletId, walletId), isNull(investmentEntry.recurringId), between(investmentEntry.date, from, to)))
    .orderBy(desc(investmentEntry.date), desc(investmentEntry.createdAt));
  // O valor informado nunca tem conta: aqui só chegam aplicação e resgate.
  return rows.map((row) => ({ ...row, kind: row.kind === "withdrawal" ? "withdrawal" : "deposit" }));
}

/** Só os nomes, para escolher um numa lista sem buscar as taxas. */
export const investmentNames = ({ db, userId }: Ctx): Promise<Array<{ id: string; name: string }>> =>
  db.select({ id: investment.id, name: investment.name }).from(investment)
    .where(and(eq(investment.userId, userId), isNull(investment.archivedAt))).orderBy(asc(investment.createdAt));

export interface InvestmentInput {
  name: string;
  institution: string | null;
  kind: InvestmentKind;
  indexer: Indexer;
  rate: number;
  maturity: IsoDate | null;
}

export async function saveInvestment(ctx: Ctx, id: string | null, input: InvestmentInput): Promise<string> {
  const { db, userId } = ctx;
  if (id) {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(investment)
        .set(input)
        .where(and(eq(investment.userId, userId), eq(investment.id, id)))
        .returning({ id: investment.id });
      if (!updated.length) throw new UserError("Esse investimento não existe mais.");
      // O investimento fixo se chama como o lugar onde aplica.
      await tx.update(recurring).set({ description: input.name }).where(and(eq(recurring.userId, userId), eq(recurring.investmentId, id)));
    });
    return id;
  }
  const [row] = await withRoom(ctx, "investment", 1, (tx) => tx.insert(investment).values({ ...input, userId }).returning({ id: investment.id }));
  return row.id;
}

export async function addInvestmentEntry(
  ctx: Ctx,
  investmentId: string,
  input: { kind: InvestmentEntryKind; amount: Cents; date: IsoDate; walletId: string | null },
  options: { fetcher?: RateFetcher } = {},
): Promise<string> {
  const { userId, today } = ctx;
  if (input.date > today) throw new UserError("A data não pode ser no futuro.", "date");
  if (input.walletId) {
    const from = await getWallet(ctx, input.walletId);
    if (from.kind === "credit_card") throw new UserError("Escolha uma conta, não um cartão.", "walletId");
  }
  const { positions, rates } = await listInvestments(ctx, options);
  const current = positions.find((p) => p.id === investmentId);
  if (!current) throw new UserError("Esse investimento não existe mais.");
  if (input.kind === "withdrawal") {
    if (input.amount > current.position.gross) {
      throw new UserError(`O investimento vale ${formatMoney(current.position.gross)} hoje. Não dá para resgatar mais que isso.`, "amount");
    }
    const then = valuePosition(current, current.entries, input.date, rates).gross;
    // Na bolsa, o preço daquele dia só a pessoa sabe; nos outros tipos ele é calculado.
    if (then === 0 || (current.indexer !== "manual" && input.amount > then)) {
      throw new UserError(`Em ${formatDate(input.date)} o investimento valia ${formatMoney(then)}. Confira a data ou o valor.`, "date");
    }
  }
  return withRoom(ctx, "investmentEntry", 1, async (tx) => {
    // O valor de hoje depende de taxas da internet, então é calculado antes. Aqui só se confere que nada mudou no meio.
    await tx.select({ id: investment.id }).from(investment).where(and(eq(investment.id, investmentId), eq(investment.userId, userId))).for("update");
    const entries = await tx.select({ id: investmentEntry.id }).from(investmentEntry).where(and(eq(investmentEntry.userId, userId), eq(investmentEntry.investmentId, investmentId)));
    if (entries.length !== current.entries.length) throw new UserError("Esse investimento acabou de mudar em outra janela. Confira o valor e tente de novo.");
    const [row] = await tx
      .insert(investmentEntry)
      .values({ ...input, userId, investmentId, walletId: input.kind === "valuation" ? null : input.walletId })
      .returning({ id: investmentEntry.id });
    return row.id;
  });
}

export async function deleteInvestmentEntry({ db, userId }: Ctx, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [removed] = await tx.delete(investmentEntry).where(and(eq(investmentEntry.userId, userId), eq(investmentEntry.id, id))).returning();
    // Apagar a aplicação de um fixo não pode fazer ela voltar como prevista.
    if (removed?.recurringId) {
      await tx.insert(recurringSkip).values({ userId, recurringId: removed.recurringId, occurrenceDate: removed.occurrenceDate! }).onConflictDoNothing();
    }
  });
}

/** Apaga o investimento e os fixos que aplicavam nele, e solta as metas que o acompanhavam. */
export async function deleteInvestment(ctx: Ctx, id: string): Promise<void> {
  const { db, userId } = ctx;
  await db.transaction(async (tx) => {
    await tx.update(goal).set({ investmentId: null }).where(and(eq(goal.userId, userId), eq(goal.investmentId, id)));
    const rules = await tx.select({ id: recurring.id }).from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.investmentId, id)));
    await dropRules({ ...ctx, db: tx }, rules.map((rule) => rule.id));
    await tx.delete(investment).where(and(eq(investment.userId, userId), eq(investment.id, id)));
  });
}

