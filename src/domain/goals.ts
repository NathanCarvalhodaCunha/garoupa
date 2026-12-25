import { diffMonths, monthOf, shiftMonth, type IsoDate, type MonthKey } from "./dates";
import type { Cents } from "./money";

export interface GoalPlan {
  saved: Cents;
  target: Cents;
  remaining: Cents;
  progress: number;
  done: boolean;
  /** Meses até o prazo, contando o atual. */
  monthsLeft: number | null;
  /** Quanto guardar por mês para chegar no prazo. */
  perMonth: Cents | null;
  /** Média guardada por mês desde o primeiro depósito. */
  pace: Cents;
  /** Mês em que a meta fecha se o ritmo continuar. */
  expectedMonth: MonthKey | null;
  late: boolean;
}

export function planGoal(input: {
  target: Cents;
  deadline: IsoDate | null;
  entries: Array<{ amount: Cents; date: IsoDate }>;
  today: IsoDate;
}): GoalPlan {
  const { target, deadline, entries, today } = input;
  const saved = entries.reduce((total, e) => total + e.amount, 0);
  const remaining = Math.max(0, target - saved);
  const done = target > 0 && saved >= target;

  const first = entries.reduce<IsoDate | null>((min, e) => (min === null || e.date < min ? e.date : min), null);
  const monthsSaving = first ? Math.max(1, diffMonths(monthOf(first), monthOf(today)) + 1) : 0;
  const pace = monthsSaving > 0 ? Math.max(0, Math.round(saved / monthsSaving)) : 0;
  const expectedMonth = done || pace <= 0 ? null : shiftMonth(monthOf(today), Math.ceil(remaining / pace));

  const monthsLeft = deadline ? Math.max(0, diffMonths(monthOf(today), monthOf(deadline)) + 1) : null;
  const perMonth = done || monthsLeft === null ? null : monthsLeft === 0 ? remaining : Math.ceil(remaining / monthsLeft);

  return {
    saved,
    target,
    remaining,
    progress: target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0,
    done,
    monthsLeft,
    perMonth,
    pace,
    expectedMonth,
    late: !done && deadline !== null && (deadline < today || (expectedMonth !== null && expectedMonth > monthOf(deadline))),
  };
}
