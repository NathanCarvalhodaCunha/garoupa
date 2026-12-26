import { dayOf, daysInMonth, firstDay, monthOf, type IsoDate, type MonthKey } from "./dates";
import { isVariable, tally, type Tally } from "./ledger";
import type { Cents } from "./money";
import type { LedgerEntry } from "./types";

export interface Outlook {
  month: MonthKey;
  /** Quanto existe para gastar no mês: o que entra, ou o teto que a pessoa definiu. */
  base: Cents;
  baseSource: "income" | "limit";
  income: Tally;
  expense: Tally;
  spent: Cents;
  upcoming: Cents;
  saved: Cents;
  /** base − gasto − a pagar − guardado. Negativo quando o mês estourou. */
  free: Cents;
  /** Dias que ainda restam, contando hoje. */
  daysLeft: number;
  perDay: Cents;
  /** Ritmo dos gastos do dia a dia, por dia. */
  pace: Cents;
  /** Quanto o mês deve somar em gastos se o ritmo continuar. */
  projected: Cents;
  /** O que deve sobrar da base no fim do mês. */
  projectedFree: Cents;
  /** Fração do mês que já passou, de 0 a 1. */
  elapsed: number;
}

/** Média diária de gastos do dia a dia nos meses anteriores; null se não houver histórico. */
function historicalPace(history: LedgerEntry[]): number | null {
  const months = new Map<MonthKey, Cents>();
  for (const entry of history) {
    if (entry.kind !== "expense" || entry.status !== "done") continue;
    const month = monthOf(entry.date);
    months.set(month, (months.get(month) ?? 0) + (isVariable(entry) ? entry.amount : 0));
  }
  if (months.size === 0) return null;
  let total = 0;
  let days = 0;
  for (const [month, amount] of months) {
    total += amount;
    days += daysInMonth(month);
  }
  return total / days;
}

export function monthOutlook(input: {
  month: MonthKey;
  today: IsoDate;
  entries: LedgerEntry[];
  /** Linhas dos meses anteriores, usadas só para estimar o ritmo. */
  history: LedgerEntry[];
  limit: Cents | null;
  /** O que foi para metas e investimentos no mês. */
  saved: Cents;
}): Outlook {
  const { month, today, entries, history, limit, saved } = input;
  const income = tally(entries, "income");
  const expense = tally(entries, "expense");
  const base = limit ?? income.total;
  const free = base - expense.total - saved;

  const length = daysInMonth(month);
  const current = monthOf(today);
  const passed = month < current ? length : month > current ? 0 : dayOf(today);
  const daysLeft = month < current ? 0 : month > current ? length : length - passed + 1;

  // No começo do mês quase não há dados, então o histórico pesa mais;
  // conforme os dias passam, vale o que está acontecendo agora.
  let variable = 0;
  for (const entry of entries) if (isVariable(entry) && entry.status === "done") variable += entry.amount;
  const currentPace = passed > 0 ? variable / passed : null;
  const pastPace = historicalPace(history);
  const weight = passed / length;
  const pace =
    currentPace === null ? (pastPace ?? 0) : pastPace === null ? currentPace : currentPace * weight + pastPace * (1 - weight);

  const daysAhead = length - passed;
  const projected = expense.total + Math.round(pace * daysAhead);

  return {
    month,
    base,
    baseSource: limit === null ? "income" : "limit",
    income,
    expense,
    spent: expense.done,
    upcoming: expense.pending,
    saved,
    free,
    daysLeft,
    perDay: daysLeft > 0 ? Math.max(0, Math.floor(free / daysLeft)) : 0,
    pace: Math.round(pace),
    projected,
    projectedFree: base - projected - saved,
    elapsed: weight,
  };
}

export interface MonthParts {
  spent: number;
  upcoming: number;
  saved: number;
  free: number;
  /** Gastou, ou já tem para pagar, mais do que há no mês. */
  over: boolean;
  /** Falso enquanto nada foi anotado em "o que entra": não existe um total para repartir. */
  known: boolean;
}

/** Frações de 0 a 1 que desenham o círculo do mês. Sempre somam 1; sem um total para repartir, ele fica todo sem cor. */
export function monthParts(outlook: Pick<Outlook, "base" | "spent" | "upcoming" | "saved" | "free">): MonthParts {
  const { spent, upcoming, free } = outlook;
  const saved = Math.max(0, outlook.saved);
  if (outlook.base <= 0) return { spent: 1, upcoming: 0, saved: 0, free: 0, over: false, known: false };
  const whole = Math.max(outlook.base, spent + upcoming + saved);
  const parts = { spent: spent / whole, upcoming: upcoming / whole, saved: saved / whole };
  return { ...parts, free: Math.max(0, 1 - parts.spent - parts.upcoming - parts.saved), over: free < 0, known: true };
}

/** Gasto acumulado dia a dia, do dia 1 até `until`. */
export function cumulativeSpending(entries: LedgerEntry[], month: MonthKey, until: IsoDate): Cents[] {
  const length = daysInMonth(month);
  const last = until < firstDay(month) ? 0 : monthOf(until) === month ? dayOf(until) : length;
  const perDay = new Array<number>(length + 1).fill(0);
  for (const entry of entries) {
    if (entry.kind === "expense" && entry.status === "done" && monthOf(entry.date) === month) {
      perDay[dayOf(entry.date)] += entry.amount;
    }
  }
  const series: Cents[] = [];
  let total = 0;
  for (let day = 1; day <= last; day++) series.push((total += perDay[day]));
  return series;
}
