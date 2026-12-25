/** Datas de calendário, sem hora nem fuso: "2026-12-25". */
export type IsoDate = string;
/** Mês de calendário: "2026-12". */
export type MonthKey = string;

const DAY = 86_400_000;

export const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;
export const WEEKDAYS = [
  "domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado",
] as const;

const pad = (n: number, size = 2) => String(n).padStart(size, "0");

/** Fora de 1990 a 2100 é erro de digitação: quem escreve "26" no ano acaba em 0026. */
const plausible = (value: string) => value >= "1990" && value < "2101";

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return plausible(value) && fromTime(toTime(value)) === value;
}

export function isMonthKey(value: unknown): value is MonthKey {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && plausible(value);
}

function toTime(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromTime(time: number): IsoDate {
  const d = new Date(time);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Hoje no fuso de quem usa, não no do servidor. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const monthOf = (date: IsoDate): MonthKey => date.slice(0, 7);
export const dayOf = (date: IsoDate): number => Number(date.slice(8, 10));
export const yearOf = (value: IsoDate | MonthKey): number => Number(value.slice(0, 4));
export const weekdayOf = (date: IsoDate): number => new Date(toTime(date)).getUTCDay();

export const addDays = (date: IsoDate, days: number): IsoDate => fromTime(toTime(date) + days * DAY);
/** Dias corridos de `from` até `to` (negativo se `to` vier antes). */
export const diffDays = (from: IsoDate, to: IsoDate): number => Math.round((toTime(to) - toTime(from)) / DAY);

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Dia dentro do mês; dia 31 vira o último dia em meses mais curtos. */
export const dateIn = (month: MonthKey, day: number): IsoDate =>
  `${month}-${pad(Math.min(Math.max(day, 1), daysInMonth(month)))}`;

export const firstDay = (month: MonthKey): IsoDate => `${month}-01`;
export const lastDay = (month: MonthKey): IsoDate => dateIn(month, 31);

export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${pad(Math.floor(index / 12), 4)}-${pad((((index % 12) + 12) % 12) + 1)}`;
}

/** Soma meses mantendo o dia original sempre que ele existir. */
export const addMonths = (date: IsoDate, months: number, anchorDay = dayOf(date)): IsoDate =>
  dateIn(shiftMonth(monthOf(date), months), anchorDay);

export function diffMonths(from: MonthKey, to: MonthKey): number {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function monthRange(from: MonthKey, count: number): MonthKey[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => shiftMonth(from, i));
}

export const maxDate = (a: IsoDate, b: IsoDate): IsoDate => (a > b ? a : b);
export const minDate = (a: IsoDate, b: IsoDate): IsoDate => (a < b ? a : b);

/** "dezembro" no ano corrente, "dezembro de 2027" fora dele. */
export function monthName(month: MonthKey, today?: IsoDate): string {
  const name = MONTHS[Number(month.slice(5, 7)) - 1];
  return today && yearOf(today) === yearOf(month) ? name : `${name} de ${yearOf(month)}`;
}

export const monthShort = (month: MonthKey): string => MONTHS[Number(month.slice(5, 7)) - 1].slice(0, 3);

export const formatDate = (date: IsoDate): string => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
export const formatDayMonth = (date: IsoDate): string => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** "hoje", "amanhã", "ontem", "sexta, 18 de dezembro". */
export function relativeDay(date: IsoDate, today: IsoDate): string {
  const diff = diffDays(today, date);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff === -1) return "ontem";
  const base = `${WEEKDAYS[weekdayOf(date)]}, ${dayOf(date)} de ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
  return yearOf(date) === yearOf(today) ? base : `${base} de ${yearOf(date)}`;
}

/** Versão curta para listas: "hoje", "sáb, 20/12", "20/12/2025". */
export function shortDay(date: IsoDate, today: IsoDate): string {
  if (Math.abs(diffDays(today, date)) <= 1) return relativeDay(date, today);
  // Janeiro visto de dezembro não precisa do ano para ser entendido.
  return Math.abs(diffDays(today, date)) < 180 ? `${WEEKDAYS[weekdayOf(date)].slice(0, 3)}, ${formatDayMonth(date)}` : formatDate(date);
}
