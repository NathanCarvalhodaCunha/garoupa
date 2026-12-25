import { addDays, diffDays, weekdayOf, yearOf, type IsoDate } from "./dates";

/** Domingo de Páscoa pelo algoritmo de Meeus/Jones/Butcher. */
export function easter(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const cache = new Map<number, Set<IsoDate>>();

/** Feriados nacionais em que o mercado financeiro não abre. */
export function nationalHolidays(year: number): Set<IsoDate> {
  const cached = cache.get(year);
  if (cached) return cached;
  const pascoa = easter(year);
  const days = new Set<IsoDate>([
    `${year}-01-01`,
    addDays(pascoa, -48), // segunda de Carnaval
    addDays(pascoa, -47), // terça de Carnaval
    addDays(pascoa, -2), // Sexta-feira Santa
    `${year}-04-21`,
    `${year}-05-01`,
    addDays(pascoa, 60), // Corpus Christi
    `${year}-09-07`,
    `${year}-10-12`,
    `${year}-11-02`,
    `${year}-11-15`,
    `${year}-12-25`,
  ]);
  // Consciência Negra virou feriado nacional pela Lei 14.759/2023.
  if (year >= 2024) days.add(`${year}-11-20`);
  cache.set(year, days);
  return days;
}

export function isBusinessDay(date: IsoDate): boolean {
  const weekday = weekdayOf(date);
  return weekday !== 0 && weekday !== 6 && !nationalHolidays(yearOf(date)).has(date);
}

/** Para cada ano, quantos dias úteis vêm antes de cada dia do ano. */
const tables = new Map<number, { before: Uint16Array; total: number }>();

function table(year: number) {
  let cached = tables.get(year);
  if (!cached) {
    const days = diffDays(`${year}-01-01`, `${year + 1}-01-01`);
    const before = new Uint16Array(days);
    let total = 0;
    let day = `${year}-01-01`;
    for (let i = 0; i < days; i++, day = addDays(day, 1)) {
      before[i] = total;
      if (isBusinessDay(day)) total++;
    }
    tables.set(year, (cached = { before, total }));
  }
  return cached;
}

/** Dias úteis em [from, to): o dia da aplicação conta, o do resgate não. */
export function businessDaysBetween(from: IsoDate, to: IsoDate): number {
  if (to <= from) return 0;
  const position = (date: IsoDate) => table(yearOf(date)).before[diffDays(`${yearOf(date)}-01-01`, date)];
  let count = position(to) - position(from);
  for (let year = yearOf(from); year < yearOf(to); year++) count += table(year).total;
  return count;
}
