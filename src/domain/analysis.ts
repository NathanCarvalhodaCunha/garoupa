import { addDays, monthOf, weekdayOf, type IsoDate, type MonthKey } from "./dates";
import type { Cents } from "./money";
import { isWholeMonth } from "./outlook";
import type { LedgerEntry } from "./types";

export interface MonthFlow {
  month: MonthKey;
  income: Cents;
  expense: Cents;
  /** O gasto do mês dividido em três: o que se repete, o que foi parcelado e o resto. */
  fixed: Cents;
  installments: Cents;
  daily: Cents;
}

export function monthlyFlow(entries: Iterable<LedgerEntry>, months: readonly MonthKey[]): MonthFlow[] {
  const flows = new Map(months.map((month) => [month, { month, income: 0, expense: 0, fixed: 0, installments: 0, daily: 0 }]));
  for (const entry of entries) {
    const flow = flows.get(monthOf(entry.date));
    if (!flow) continue;
    if (entry.kind === "income") flow.income += entry.amount;
    // O investimento fixo sai da conta, mas não é gasto: aparece no patrimônio.
    else if (entry.kind === "expense") {
      flow.expense += entry.amount;
      flow[entry.recurringId ? "fixed" : entry.installment ? "installments" : "daily"] += entry.amount;
    }
  }
  return [...flows.values()];
}

/** Meses já fechados, com algum movimento e anotados por inteiro: só eles entram nas médias. */
export const closedMonths = (flows: readonly MonthFlow[], today: IsoDate, since: IsoDate | null): MonthFlow[] =>
  flows.filter((f) => f.month < monthOf(today) && isWholeMonth(f.month, since) && f.income + f.expense > 0);

/**
 * Média do gasto do dia a dia em cada dia da semana (0 = domingo), contando
 * também os dias em que não houve gasto nenhum.
 */
export function weekdaySpending(entries: Iterable<LedgerEntry>, from: IsoDate, until: IsoDate): Cents[] {
  const totals = Array<number>(7).fill(0);
  const days = Array<number>(7).fill(0);
  for (let date = from; date <= until; date = addDays(date, 1)) days[weekdayOf(date)]++;
  for (const entry of entries) {
    if (entry.kind !== "expense" || entry.recurringId || entry.installment || entry.date < from || entry.date > until) continue;
    totals[weekdayOf(entry.date)] += entry.amount;
  }
  return totals.map((total, i) => (days[i] ? Math.round(total / days[i]) : 0));
}

/** Saldo no fim de cada mês, a partir do saldo inicial e do que entrou e saiu em cada um. */
export function runningBalance(opening: Cents, flows: ReadonlyMap<MonthKey, Cents>, months: readonly MonthKey[]): Cents[] {
  return months.map((month) => {
    let total = opening;
    for (const [key, value] of flows) if (key <= month) total += value;
    return total;
  });
}
