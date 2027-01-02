import { and, eq } from "drizzle-orm";
import { buildInstallments, invoiceMonthFor, invoicePeriod } from "../../domain/cards";
import { addDays, addMonths, dateIn, dayOf, lastDay, monthOf, monthRange, shiftMonth, type IsoDate } from "../../domain/dates";
import { occurrencesBetween, type Frequency } from "../../domain/recurrence";
import type { Method } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { category, goal, goalEntry, investment, investmentEntry, preferences, recurring, transaction, wallet } from "../db/schema";
import { clearData, getPreferences, isUntouched } from "./preferences";

/** Sorteio com semente fixa: o exemplo é sempre o mesmo. */
function dice(seed: number) {
  let state = seed;
  const next = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  return {
    between: (min: number, max: number) => Math.round(min + next() * (max - min)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    chance: (odds: number) => next() < odds,
  };
}

/** O tutorial precisa de telas com números. Uma conta vazia ganha o exemplo; as outras mostram o que já têm. */
export async function prepareTutorial(ctx: Ctx): Promise<{ sample: boolean }> {
  if (await isUntouched(ctx)) {
    await loadSample(ctx).catch((error) => {
      // Outra aba chegou antes, e o exemplo já está lá.
      if (!(error instanceof UserError)) throw error;
    });
  }
  return { sample: (await getPreferences(ctx)).sample };
}

/** Preenche uma conta vazia com cinco meses de uma vida financeira fictícia, terminando hoje. */
export async function loadSample(ctx: Ctx): Promise<void> {
  const { db, userId, today } = ctx;
  const roll = dice(100);
  const thisMonth = monthOf(today);
  const months = monthRange(shiftMonth(thisMonth, -4), 5);

  await db.transaction(async (tx) => {
    // A trava faz um segundo clique esperar, e então ele encontra a conta já usada.
    await tx.select({ id: preferences.userId }).from(preferences).where(eq(preferences.userId, userId)).for("update");
    if (!(await isUntouched({ db: tx, userId }))) {
      throw new UserError("Você já tem coisas anotadas aqui, e o exemplo tomaria o lugar delas. Para ver o exemplo, use uma conta vazia.");
    }
    await clearData(tx, userId);
    const categories = new Map((await tx.select().from(category).where(eq(category.userId, userId))).map((c) => [c.slug!, c.id]));
    const [checking, cash] = await tx.select().from(wallet).where(eq(wallet.userId, userId)).orderBy(wallet.createdAt);
    await tx.update(wallet).set({ openingBalance: 231_840 }).where(and(eq(wallet.userId, userId), eq(wallet.id, checking.id)));
    await tx.update(wallet).set({ openingBalance: 42_000 }).where(and(eq(wallet.userId, userId), eq(wallet.id, cash.id)));
    const cycle = { closingDay: 27, dueDay: 5 };
    const [card] = await tx
      .insert(wallet)
      .values({ userId, name: "Cartão do dia a dia", kind: "credit_card", color: "garca", creditLimit: 600_000, ...cycle, createdAt: new Date(Date.now() + 5) })
      .returning();

    type Row = typeof transaction.$inferInsert;
    const rows: Row[] = [];
    const push = (row: Partial<Row> & Pick<Row, "description" | "amount" | "date">) => {
      const walletId = row.walletId ?? checking.id;
      const onCard = walletId === card.id;
      rows.push({
        userId, kind: "expense", method: onCard ? "credit" : "pix", paid: true, ...row, walletId,
        invoiceMonth: row.invoiceMonth ?? (onCard ? invoiceMonthFor(row.date, cycle) : null),
      });
    };

    /* Fixos */
    const rules: Array<{ kind?: "income"; description: string; amount: number; day: number; slug: string; walletId?: string; method?: Method; autopay: boolean; vary?: number; before?: number; frequency?: Frequency }> = [
      { kind: "income", description: "Salário", amount: 485_000, day: 5, slug: "salario", method: "transfer", autopay: true },
      { description: "Aluguel", amount: 135_000, day: 10, slug: "moradia", autopay: false },
      { description: "Conta de luz", amount: 18_400, day: 18, slug: "contas", method: "boleto", autopay: false, vary: 4_200 },
      { description: "Internet", amount: 10_990, day: 15, slug: "contas", method: "debit", autopay: true },
      { description: "Celular", amount: 5_500, day: 20, slug: "contas", method: "debit", autopay: true },
      { description: "Streaming de filmes", amount: 4_490, day: 8, slug: "assinaturas", walletId: card.id, autopay: true, before: 3_990 },
      { description: "Streaming de música", amount: 2_390, day: 12, slug: "assinaturas", walletId: card.id, autopay: true },
      { description: "Academia", amount: 11_990, day: 3, slug: "saude", walletId: card.id, autopay: true },
    ];
    for (const rule of rules) {
      const startDate = dateIn(months[0], rule.day);
      const [created] = await tx
        .insert(recurring)
        .values({
          userId, kind: rule.kind ?? "expense", description: rule.description, amount: rule.amount, walletId: rule.walletId ?? checking.id,
          categoryId: categories.get(rule.slug), method: rule.walletId ? "credit" : (rule.method ?? "pix"), startDate, autopay: rule.autopay,
        })
        .returning();
      for (const date of occurrencesBetween(created, startDate, today)) {
        push({
          kind: rule.kind ?? "expense", description: created.description, date, walletId: created.walletId, categoryId: created.categoryId, method: created.method,
          amount: rule.before && monthOf(date) < thisMonth ? rule.before : rule.amount + (rule.vary ? roll.between(-rule.vary, rule.vary) : 0),
          recurringId: created.id, occurrenceDate: date,
        });
      }
    }

    /* Parcelas */
    const plan = (description: string, slug: string, total: number, count: number, firstDate: IsoDate, onCard: boolean) => {
      const group = crypto.randomUUID();
      for (const part of buildInstallments({ total, count, firstDate, card: onCard ? cycle : null })) {
        push({
          description, amount: part.amount, date: part.date, categoryId: categories.get(slug), walletId: onCard ? card.id : checking.id,
          method: onCard ? "credit" : "boleto", paid: onCard || part.date <= today, invoiceMonth: part.invoiceMonth,
          installmentGroup: group, installmentNumber: part.number, installmentCount: part.count,
        });
      }
    };
    plan("Notebook", "compras", 298_800, 12, dateIn(months[1], 14), true);
    plan("Tênis de corrida", "compras", 41_970, 3, dateIn(months[3], 9), true);
    plan("Curso de inglês", "educacao", 90_000, 6, dateIn(months[2], 12), false);

    /* Dia a dia */
    const until = (date: IsoDate) => date <= today;
    const places = {
      restaurante: ["Almoço no centro", "Pizza", "Padaria da esquina", "Lanche da tarde", "Marmita", "Café com amigos"],
      transporte: ["Corrida de aplicativo", "Combustível", "Estacionamento", "Recarga do bilhete"],
      lazer: ["Cinema", "Jogo em promoção", "Show no parque"],
      saude: ["Farmácia", "Consulta"],
    } as const;
    for (let day = dateIn(months[0], 1); until(day); day = addDays(day, 1)) {
      const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
      if (weekday === 6) push({ description: "Mercado da semana", amount: roll.between(11_800, 21_500), date: day, categoryId: categories.get("mercado"), method: "debit" });
      if (weekday === 3 && roll.chance(0.7)) push({ description: "Feira", amount: roll.between(2_800, 6_200), date: day, categoryId: categories.get("mercado"), walletId: cash.id, method: "cash" });
      if (roll.chance(0.3)) push({ description: roll.pick(places.restaurante), amount: roll.between(1_600, 7_400), date: day, categoryId: categories.get("restaurante"), walletId: roll.chance(0.6) ? card.id : checking.id });
      if (roll.chance(0.22)) push({ description: roll.pick(places.transporte), amount: roll.between(1_100, 6_800), date: day, categoryId: categories.get("transporte"), walletId: roll.chance(0.7) ? card.id : checking.id });
      if (roll.chance(0.06)) push({ description: roll.pick(places.lazer), amount: roll.between(2_900, 11_900), date: day, categoryId: categories.get("lazer"), walletId: card.id });
      if (roll.chance(0.05)) push({ description: roll.pick(places.saude), amount: roll.between(1_900, 9_800), date: day, categoryId: categories.get("saude") });
    }
    for (const [index, amount] of [[1, 80_000], [3, 62_000]] as const) {
      push({ kind: "income", description: "Site para cliente", amount, date: dateIn(months[index], 22), categoryId: categories.get("freela") });
    }
    for (const month of months) {
      const date = dateIn(month, 6);
      if (until(date)) push({ kind: "transfer", description: "Saque para a semana", amount: 15_000, date, toWalletId: cash.id, method: "transfer" });
    }

    /* Faturas que já venceram foram pagas no dia */
    const bills = new Map<string, number>();
    for (const row of rows) {
      if (row.walletId === card.id && row.invoiceMonth) bills.set(row.invoiceMonth, (bills.get(row.invoiceMonth) ?? 0) + row.amount);
    }
    for (const [month, amount] of bills) {
      const { dueOn } = invoicePeriod(month, cycle);
      if (until(dueOn)) push({ kind: "transfer", description: `Fatura ${card.name}`, amount, date: dueOn, toWalletId: card.id, method: "transfer", invoiceMonth: month });
    }
    await tx.insert(transaction).values(rows);

    /* Investimentos e metas */
    const [cdb, ipca, etf] = await tx
      .insert(investment)
      .values([
        { userId, name: "CDB de liquidez diária", institution: "Banco digital", kind: "cdb", indexer: "cdi", rate: 102, createdAt: new Date(Date.now() + 1) },
        { userId, name: "Tesouro IPCA+ 2035", institution: "Tesouro Direto", kind: "treasury", indexer: "ipca", rate: 6.4, maturity: "2035-05-15", createdAt: new Date(Date.now() + 2) },
        { userId, name: "ETF de ações brasileiras", institution: "Corretora", kind: "etf", indexer: "manual", rate: 0, createdAt: new Date(Date.now() + 3) },
      ])
      .returning();
    type Move = typeof investmentEntry.$inferInsert;
    const moves: Move[] = [
      { userId, investmentId: cdb.id, kind: "deposit", amount: 520_000, date: addMonths(today, -14) },
      { userId, investmentId: ipca.id, kind: "deposit", amount: 180_000, date: addMonths(today, -9) },
      { userId, investmentId: etf.id, kind: "deposit", amount: 90_000, date: addMonths(today, -7) },
      { userId, investmentId: etf.id, kind: "valuation", amount: 96_730, date: addDays(today, -Math.min(6, dayOf(today) - 1)) },
    ];
    for (const month of months) {
      const date = dateIn(month, 7);
      if (until(date)) moves.push({ userId, investmentId: cdb.id, kind: "deposit", amount: 40_000, date, walletId: checking.id });
    }
    await tx.insert(investmentEntry).values(moves);

    const [trip] = await tx
      .insert(goal)
      .values({ userId, name: "Viagem para a praia", target: 300_000, deadline: lastDay(shiftMonth(thisMonth, 7)), color: "mico", createdAt: new Date(Date.now() + 1) })
      .returning();
    await tx.insert(goal).values({ userId, name: "Reserva de emergência", target: 1_500_000, color: "beija-flor", investmentId: cdb.id, createdAt: new Date(Date.now() + 2) });
    await tx.insert(goalEntry).values(
      months.map((month) => dateIn(month, 6)).filter(until).map((date) => ({ userId, goalId: trip.id, amount: 20_000, date })),
    );

    for (const [slug, budget] of [["mercado", 90_000], ["restaurante", 45_000], ["transporte", 30_000], ["lazer", 20_000]] as const) {
      await tx.update(category).set({ budget }).where(and(eq(category.userId, userId), eq(category.id, categories.get(slug)!)));
    }
    await tx.update(preferences).set({ sample: true, onboarded: true }).where(eq(preferences.userId, userId));
  });
}
