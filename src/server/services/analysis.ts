import { and, eq, isNotNull, lte, or, sql } from "drizzle-orm";
import { runningBalance } from "../../domain/analysis";
import { lastDay, minDate, type MonthKey } from "../../domain/dates";
import { valuePosition } from "../../domain/investments";
import { sum, type Cents } from "../../domain/money";
import type { Ctx } from "../context";
import { investmentEntry, wallet } from "../db/schema";
import { listInvestments } from "./investments";
import { bookedMovements } from "./wallets";

export interface NetWorthPoint {
  month: MonthKey;
  /** Contas menos o que se deve nos cartões. */
  cash: Cents;
  /** Investimentos já sem imposto. */
  invested: Cents;
}

/** Patrimônio no fim de cada mês. Transferências somem na conta, porque saem de um bolso e entram no outro. */
export async function netWorthHistory(ctx: Ctx, months: readonly MonthKey[]): Promise<NetWorthPoint[]> {
  const { db, userId, today } = ctx;
  const moves = bookedMovements(ctx);
  const month = sql<string>`to_char(${moves.bookedOn}, 'YYYY-MM')`;
  const entryMonth = sql<string>`to_char(${investmentEntry.date}, 'YYYY-MM')`;
  const [[opening], flows, moved, { positions, rates }] = await Promise.all([
    db.select({ total: sql<string>`coalesce(sum(${wallet.openingBalance}), 0)` }).from(wallet).where(eq(wallet.userId, userId)),
    db
      .with(moves)
      .select({ month, total: sql<string>`sum(case ${moves.kind} when 'income' then ${moves.amount} when 'expense' then -${moves.amount} else 0 end)` })
      .from(moves)
      .where(and(lte(moves.bookedOn, today), or(eq(moves.paid, true), eq(moves.onCard, true))))
      .groupBy(month),
    db
      .select({
        month: entryMonth,
        total: sql<string>`sum(case ${investmentEntry.kind} when 'deposit' then -${investmentEntry.amount} when 'withdrawal' then ${investmentEntry.amount} else 0 end)`,
      })
      .from(investmentEntry)
      .where(and(eq(investmentEntry.userId, userId), isNotNull(investmentEntry.walletId)))
      .groupBy(entryMonth),
    listInvestments(ctx),
  ]);

  const perMonth = new Map<MonthKey, Cents>();
  for (const row of [...flows, ...moved]) perMonth.set(row.month, (perMonth.get(row.month) ?? 0) + Number(row.total));
  const cash = runningBalance(Number(opening.total), perMonth, months);
  return months.map((key, i) => {
    const end = minDate(lastDay(key), today);
    return {
      month: key,
      cash: cash[i],
      invested: sum(positions.map((p) => valuePosition(p, p.entries.filter((e) => e.date <= end), end, rates).net)),
    };
  });
}
