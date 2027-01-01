import { addDays, addMonths, dateIn, dayOf, diffDays, diffMonths, formatDate, formatDayMonth, monthOf, shiftMonth, WEEKDAYS, weekdayOf, type IsoDate } from "./dates";
import type { Cents } from "./money";

export const FREQUENCIES = [
  "weekly", "biweekly", "monthly", "bimonthly", "quarterly", "semiannual", "yearly",
] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "Toda semana",
  biweekly: "A cada 2 semanas",
  monthly: "Todo mês",
  bimonthly: "A cada 2 meses",
  quarterly: "A cada 3 meses",
  semiannual: "A cada 6 meses",
  yearly: "Todo ano",
};

const STEP_DAYS: Partial<Record<Frequency, number>> = { weekly: 7, biweekly: 14 };
const STEP_MONTHS: Partial<Record<Frequency, number>> = {
  monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, yearly: 12,
};
const PER_YEAR: Record<Frequency, number> = {
  weekly: 52, biweekly: 26, monthly: 12, bimonthly: 6, quarterly: 4, semiannual: 2, yearly: 1,
};

export interface RecurrenceRule {
  frequency: Frequency;
  startDate: IsoDate;
  endDate: IsoDate | null;
}

/**
 * Datas em que a regra cai dentro de [from, to], incluindo as pontas.
 * Sempre calcula a partir da data inicial, então quem vence dia 31
 * volta para o dia 31 depois de passar por fevereiro.
 */
export function occurrencesBetween(rule: RecurrenceRule, from: IsoDate, to: IsoDate): IsoDate[] {
  const start = from > rule.startDate ? from : rule.startDate;
  const end = rule.endDate && rule.endDate < to ? rule.endDate : to;
  if (start > end) return [];

  const dates: IsoDate[] = [];
  const stepDays = STEP_DAYS[rule.frequency];
  if (stepDays) {
    const skipped = Math.ceil(diffDays(rule.startDate, start) / stepDays);
    for (let day = addDays(rule.startDate, skipped * stepDays); day <= end; day = addDays(day, stepDays)) {
      dates.push(day);
    }
    return dates;
  }

  const stepMonths = STEP_MONTHS[rule.frequency]!;
  const anchorMonth = monthOf(rule.startDate);
  const anchorDay = dayOf(rule.startDate);
  let index = Math.floor(diffMonths(anchorMonth, monthOf(start)) / stepMonths);
  for (;;) {
    const date = dateIn(shiftMonth(anchorMonth, index * stepMonths), anchorDay);
    if (date > end) return dates;
    if (date >= start) dates.push(date);
    index++;
  }
}

/** Próxima ocorrência em `date` ou depois; null se a regra já terminou. */
export function nextOccurrence(rule: RecurrenceRule, date: IsoDate): IsoDate | null {
  const from = date > rule.startDate ? date : rule.startDate;
  return occurrencesBetween(rule, from, addDays(from, 366))[0] ?? null;
}

export const yearlyAmount = (amount: Cents, frequency: Frequency): Cents => amount * PER_YEAR[frequency];
/** Vem todo mês, uma vez ou mais. O resto, como a conta anual, só pesa no mês em que vence. */
export const isEveryMonth = (frequency: Frequency): boolean => PER_YEAR[frequency] >= 12;
/** Quanto a regra pesa por mês, em média. */
export const monthlyAmount = (amount: Cents, frequency: Frequency): Cents =>
  Math.round(yearlyAmount(amount, frequency) / 12);
/** Quanto a regra soma nos 12 meses a partir de `today`, contando quando ela começa e quando acaba. */
export const yearAhead = (rule: RecurrenceRule & { amount: Cents }, today: IsoDate): Cents =>
  rule.amount * occurrencesBetween(rule, today, addDays(addMonths(today, 12), -1)).length;

/** Como se fala: "todo dia 10", "toda segunda até 28/06/2027", "a cada 3 meses, próximo em 15/03". */
export function describeSchedule({ frequency, startDate, endDate }: RecurrenceRule, next: IsoDate | null): string {
  const until = endDate ? ` até ${formatDate(endDate)}` : "";
  if (frequency === "monthly") return `todo dia ${dayOf(startDate)}${until}`;
  if (frequency === "weekly") {
    const day = weekdayOf(startDate);
    return `${day === 0 || day === 6 ? "todo" : "toda"} ${WEEKDAYS[day]}${until}`;
  }
  return `${FREQUENCY_LABEL[frequency].toLowerCase()}${until}${next ? `, próximo em ${formatDayMonth(next)}` : ""}`;
}
