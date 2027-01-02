import { diffMonths, formatDate, maxDate, monthName, monthOf, shiftMonth, type IsoDate, type MonthKey } from "./dates";
import { formatMoney, type Cents } from "./money";

interface Deposit {
  amount: Cents;
  date: IsoDate;
}

/** O que os investimentos fixos ainda vão colocar num mesmo lugar. */
export interface FixedDeposits {
  /** Quanto dão por mês, em média. */
  perMonth: Cents;
  /** Algum deles não vem todo mês: a média não é o que a pessoa guarda em cada um. */
  uneven: boolean;
  /** Quanto entra em cada dia, do mais próximo para o mais distante. */
  coming: Deposit[];
}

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
  /** Quanto os investimentos fixos dão por mês, quando eles bastam para fechar a meta. */
  fixed: Cents | null;
  /** Algum desses investimentos fixos não vem todo mês. */
  uneven: boolean;
  /** Mês em que a meta fecha: com os investimentos fixos ou, sem eles, se o ritmo continuar. */
  expectedMonth: MonthKey | null;
  late: boolean;
}

export function planGoal(input: {
  target: Cents;
  deadline: IsoDate | null;
  entries: Deposit[];
  fixed?: FixedDeposits;
  today: IsoDate;
}): GoalPlan {
  const { target, deadline, entries, fixed, today } = input;
  const saved = entries.reduce((total, e) => total + e.amount, 0);
  const remaining = Math.max(0, target - saved);
  const done = target > 0 && saved >= target;

  const first = entries.reduce<IsoDate | null>((min, e) => (min === null || e.date < min ? e.date : min), null);
  const monthsSaving = first ? Math.max(1, diffMonths(monthOf(first), monthOf(today)) + 1) : 0;
  const pace = monthsSaving > 0 ? Math.max(0, Math.round(saved / monthsSaving)) : 0;
  // O que já está marcado diz mais do que a média do passado, que um primeiro depósito grande ou pequeno distorce.
  let missing = remaining;
  const last = done ? undefined : fixed?.coming.find(({ amount }) => (missing -= amount) <= 0);
  const byPace = done || pace <= 0 ? null : shiftMonth(monthOf(today), Math.ceil(remaining / pace));
  const expectedMonth = last ? maxDate(monthOf(last.date), monthOf(today)) : byPace;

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
    fixed: last ? fixed!.perMonth : null,
    uneven: Boolean(last && fixed!.uneven),
    expectedMonth,
    late: !done && deadline !== null && (deadline < today || (expectedMonth !== null && expectedMonth > monthOf(deadline))),
  };
}

/** Uma frase só: o que fazer agora para chegar lá. */
export function goalAdvice(plan: GoalPlan, deadline: IsoDate | null, today: IsoDate): string {
  const { done, saved, target, remaining, perMonth, pace, fixed, uneven, expectedMonth, late } = plan;
  if (done) return saved > target ? `Meta cumprida, com ${formatMoney(saved - target)} de sobra.` : "Meta cumprida.";
  if (deadline && deadline < today) return `O prazo era ${formatDate(deadline)}. Ainda faltam ${formatMoney(remaining)}.`;

  const soon = expectedMonth && monthName(expectedMonth, today);
  // "Até" porque o rendimento, que não entra na conta, só pode adiantar.
  const withFixed = fixed !== null && (uneven ? "Com seus investimentos fixos," : `Com ${formatMoney(fixed)} por mês de investimento fixo,`);
  if (deadline && perMonth !== null) {
    if (withFixed && !late) return `${withFixed} fecha até ${soon}, dentro do prazo.`;
    const advice = `Guarde ${formatMoney(perMonth)} por mês para chegar em ${monthName(monthOf(deadline), today)}.`;
    if (late && soon) return `${advice} ${withFixed || `No ritmo de até agora, ${formatMoney(pace)} por mês,`} só em ${soon}.`;
    return pace > 0 ? `${advice} Você está no ritmo.` : advice;
  }
  const missing = `Faltam ${formatMoney(remaining)}.`;
  if (!soon) return missing;
  return withFixed ? `${missing} ${withFixed} fecha até ${soon}.` : `${missing} Guardando ${formatMoney(pace)} por mês, como até agora, fecha em ${soon}.`;
}
