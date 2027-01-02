import { addDays, addMonths, dateIn, dayOf, daysInMonth, diffDays, diffMonths, firstDay, maxDate, minDate, monthOf, monthRange, shiftMonth, type IsoDate, type MonthKey } from "./dates";
import type { Note } from "./types";
import { businessDaysBetween, isBusinessDay } from "./holidays";
import { sum, type Cents } from "./money";

export const INVESTMENT_KINDS = [
  "cdb", "lci_lca", "treasury", "savings", "fund", "stock", "fii", "etf", "crypto", "pension", "other",
] as const;
export type InvestmentKind = (typeof INVESTMENT_KINDS)[number];
export const INVESTMENT_KIND_LABEL: Record<InvestmentKind, string> = {
  cdb: "CDB",
  lci_lca: "LCI ou LCA",
  treasury: "Tesouro Direto",
  savings: "Poupança",
  fund: "Fundo",
  stock: "Ações",
  fii: "Fundo imobiliário",
  etf: "ETF",
  crypto: "Cripto",
  pension: "Previdência",
  other: "Outro",
};

/** Classes para ver onde o dinheiro está, na ordem fixa das cores dos gráficos. */
export const INVESTMENT_CLASSES = [
  { key: "fixed", name: "Renda fixa", note: "garoupa", kinds: ["cdb", "lci_lca", "treasury", "savings"] },
  { key: "fund", name: "Fundos", note: "onca", kinds: ["fund"] },
  { key: "stock", name: "Ações", note: "garca", kinds: ["stock"] },
  { key: "fii", name: "Fundos imobiliários", note: "mico", kinds: ["fii"] },
  { key: "etf", name: "ETFs", note: "arara", kinds: ["etf"] },
  { key: "crypto", name: "Cripto", note: "tartaruga", kinds: ["crypto"] },
  { key: "pension", name: "Previdência", note: "beija-flor", kinds: ["pension"] },
  { key: "other", name: "Outros", note: "lobo-guara", kinds: ["other"] },
] as const satisfies ReadonlyArray<{ key: string; name: string; note: Note; kinds: readonly InvestmentKind[] }>;
export const investmentClass = (kind: InvestmentKind) => INVESTMENT_CLASSES.find((c) => (c.kinds as readonly InvestmentKind[]).includes(kind))!;

export const INDEXERS = ["cdi", "selic", "ipca", "prefixed", "savings", "manual"] as const;
export type Indexer = (typeof INDEXERS)[number];
export const INDEXER_LABEL: Record<Indexer, string> = {
  cdi: "% do CDI",
  selic: "Selic + taxa",
  ipca: "IPCA + taxa",
  prefixed: "Prefixado",
  savings: "Poupança",
  manual: "Eu informo o valor",
};

/** O que cada tipo aceita como rendimento. O primeiro é o mais comum. */
export const indexersFor = (kind: InvestmentKind): readonly Indexer[] =>
  kind === "savings" ? ["savings"] : kind === "stock" || kind === "fii" || kind === "etf" || kind === "crypto" ? ["manual"] : ["cdi", "selic", "ipca", "prefixed", "manual"];

const percent = (rate: number) => rate.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** "110% do CDI", "IPCA + 6,2% ao ano". Vazio quando a pessoa informa o valor. */
export function describeTerms({ indexer, rate }: Pick<InvestmentTerms, "indexer" | "rate">): string {
  switch (indexer) {
    case "cdi": return `${percent(rate)}% do CDI`;
    case "selic": return rate ? `Selic + ${percent(rate)}% ao ano` : "Selic";
    case "ipca": return `IPCA + ${percent(rate)}% ao ano`;
    case "prefixed": return `${percent(rate)}% ao ano`;
    case "savings": return "Rende como a poupança";
    default: return "";
  }
}

/** Séries do Banco Central: CDI e Selic por dia útil, IPCA por mês, poupança por data de aniversário. */
export type RateSeries = "cdi" | "selic" | "ipca" | "savings";
export type RateTable = Partial<Record<RateSeries, ReadonlyMap<IsoDate, number>>>;

export interface InvestmentTerms {
  kind: InvestmentKind;
  indexer: Indexer;
  /** CDI: percentual do índice (100 = 100% do CDI). Demais: taxa em % ao ano. */
  rate: number;
}

export type InvestmentEntryKind = "deposit" | "withdrawal" | "valuation";
export interface InvestmentEntry {
  kind: InvestmentEntryKind;
  amount: Cents;
  date: IsoDate;
}

export interface Position {
  /** Dinheiro que saiu do bolso e continua aplicado. */
  invested: Cents;
  gross: Cents;
  gain: Cents;
  iof: Cents;
  tax: Cents;
  /** Quanto cairia na conta se resgatasse tudo hoje. */
  net: Cents;
  /** Falso quando não dá para estimar o imposto (ações, cripto, fundos imobiliários). */
  taxKnown: boolean;
}

/** Tabela regressiva do IR na renda fixa (Lei 11.033/2004), por dias corridos. */
export function incomeTaxRate(kind: InvestmentKind, investedOn: IsoDate, withdrawnOn: IsoDate): number | null {
  switch (kind) {
    case "savings":
      return 0;
    case "lci_lca":
      // Lei 15.588/2026: 5% nas letras emitidas a partir de 2027; as anteriores seguem isentas.
      return investedOn >= "2027-01-01" ? 0.05 : 0;
    case "cdb":
    case "treasury":
    case "fund": {
      const days = diffDays(investedOn, withdrawnOn);
      if (days <= 180) return 0.225;
      if (days <= 360) return 0.2;
      if (days <= 720) return 0.175;
      return 0.15;
    }
    default:
      return null;
  }
}

/** IOF sobre o rendimento de quem resgata antes de 30 dias (Decreto 6.306/2007), do 1º ao 29º dia. */
const IOF = [
  96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3,
];
export function iofRate(kind: InvestmentKind, investedOn: IsoDate, withdrawnOn: IsoDate): number {
  if (kind !== "cdb" && kind !== "treasury" && kind !== "fund") return 0;
  const days = diffDays(investedOn, withdrawnOn);
  return days >= 1 && days <= 29 ? IOF[days - 1] / 100 : 0;
}

type Series = ReadonlyMap<IsoDate, number>;

const sortedKeys = new WeakMap<Series, IsoDate[]>();
function keysOf(series: Series): IsoDate[] {
  let keys = sortedKeys.get(series);
  if (!keys) sortedKeys.set(series, (keys = [...series.keys()].sort()));
  return keys;
}

/** Último valor conhecido em `date` ou antes; se não houver, o primeiro da série. */
function lookup(series: Series | undefined, date: IsoDate, fallback: number): number {
  if (!series || series.size === 0) return fallback;
  const exact = series.get(date);
  if (exact !== undefined) return exact;
  const keys = keysOf(series);
  let low = 0;
  let high = keys.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (keys[middle] <= date) low = middle + 1;
    else high = middle;
  }
  return series.get(keys[Math.max(0, low - 1)])!;
}

/** Taxas usadas só quando o Banco Central nunca respondeu (Selic de 13,75% a.a., dez/2026). */
export const FALLBACK_RATES: Record<RateSeries, number> = { cdi: 0.050788, selic: 0.050788, ipca: 0.4, savings: 0.67 };

interface DailyIndex {
  first: IsoDate;
  end: IsoDate;
  /** A taxa de cada dia desde `first`: zero nos que não são úteis. */
  values: Float64Array;
  /** A do último dia útil. */
  last: number;
  /** Para cada percentual do índice, o fator acumulado desde `first` até o começo de cada dia. */
  factors: Map<number, Float64Array>;
}
const indexes = new WeakMap<Series, DailyIndex>();

/** O calendário é percorrido uma vez só: cem investimentos com cem percentuais diferentes usam o mesmo. */
function dailyIndex(series: Series): DailyIndex {
  let index = indexes.get(series);
  if (!index) {
    const keys = keysOf(series);
    const first = keys[0];
    const end = addDays(keys[keys.length - 1], 1);
    const values = new Float64Array(diffDays(first, end));
    let last = series.get(first)!;
    for (let i = 0, day = first; day < end; i++, day = addDays(day, 1)) {
      if (isBusinessDay(day)) values[i] = last = series.get(day) ?? last;
    }
    indexes.set(series, (index = { first, end, values, last, factors: new Map() }));
  }
  return index;
}

function factorsFor({ values, factors }: DailyIndex, share: number): Float64Array {
  let at = factors.get(share);
  if (!at) {
    at = new Float64Array(values.length + 1).fill(1);
    for (let i = 0; i < values.length; i++) at[i + 1] = at[i] * (1 + (values[i] / 100) * share);
    factors.set(share, at);
  }
  return at;
}

/** Rendimento diário acumulado em [from, to). Fora do período conhecido, repete a taxa da ponta. */
function dailyIndexFactor(series: Series | undefined, fallback: number, from: IsoDate, to: IsoDate, share: number): number {
  const repeat = (value: number, start: IsoDate, stop: IsoDate) => (1 + (value / 100) * share) ** businessDaysBetween(start, stop);
  if (!series || series.size === 0) return repeat(fallback, from, to);
  const index = dailyIndex(series);
  const { first, end } = index;
  const start = maxDate(from, first);
  const stop = minDate(to, end);
  const at = factorsFor(index, share);
  const known = start < stop ? at[diffDays(first, stop)] / at[diffDays(first, start)] : 1;
  return repeat(series.get(first)!, from, minDate(to, first)) * known * repeat(index.last, maxDate(from, end), to);
}

interface MonthlyIndex {
  first: MonthKey;
  /** O fator acumulado desde `first` até o começo de cada mês. */
  at: number[];
  firstStep: number;
  lastStep: number;
}
const monthlyIndexes = new WeakMap<Series, Map<number, MonthlyIndex>>();

function monthlyIndex(series: Series, day: number): MonthlyIndex {
  let byDay = monthlyIndexes.get(series);
  if (!byDay) monthlyIndexes.set(series, (byDay = new Map()));
  let index = byDay.get(day);
  if (!index) {
    const keys = keysOf(series);
    const first = monthOf(keys[0]);
    const last = keys[keys.length - 1];
    const step = (date: IsoDate) => 1 + lookup(series, date, 0) / 100;
    const at = [1];
    for (const month of monthRange(first, diffMonths(first, monthOf(last)) + 1)) at.push(at[at.length - 1] * step(dateIn(month, day)));
    byDay.set(day, (index = { first, at, firstStep: step(keys[0]), lastStep: step(last) }));
  }
  return index;
}

/** Rendimento de `from` a `to`, mês a mês, com a taxa publicada no dia `day` de cada um. Fora do período conhecido, repete a da ponta. */
function monthlyIndexFactor(series: Series | undefined, fallback: number, from: MonthKey, to: MonthKey, day: number): number {
  if (!series || series.size === 0) return (1 + fallback / 100) ** diffMonths(from, to);
  const { first, at, firstStep, lastStep } = monthlyIndex(series, day);
  const [start, stop, end] = [diffMonths(first, from), diffMonths(first, to), at.length - 1];
  const inside = (month: number) => at[Math.min(Math.max(month, 0), end)];
  return firstStep ** Math.max(0, Math.min(stop, 0) - start) * (inside(stop) / inside(start)) * lastStep ** Math.max(0, stop - Math.max(start, end));
}

/** Poupança só rende na data de aniversário; dias 29, 30 e 31 contam como dia 1º. */
const anniversaryOf = (date: IsoDate): IsoDate => (dayOf(date) > 28 ? firstDay(shiftMonth(monthOf(date), 1)) : date);
/** O mais recente até `to`, para quem faz aniversário no dia de `date`. */
function lastAnniversary(date: IsoDate, to: IsoDate): IsoDate {
  const thisMonth = dateIn(monthOf(to), dayOf(date));
  return thisMonth <= to ? thisMonth : addMonths(thisMonth, -1);
}

const yearlyFactor = (rate: number, businessDays: number): number => (1 + rate / 100) ** (businessDays / 252);

/** Quanto R$ 1 aplicado em `from` vale em `to`, antes de impostos. */
export function growthFactor(terms: InvestmentTerms, from: IsoDate, to: IsoDate, rates: RateTable): number {
  if (to <= from) return 1;
  switch (terms.indexer) {
    case "cdi":
      return dailyIndexFactor(rates.cdi, FALLBACK_RATES.cdi, from, to, terms.rate / 100);
    case "selic":
      return (
        dailyIndexFactor(rates.selic, FALLBACK_RATES.selic, from, to, 1) *
        yearlyFactor(terms.rate, businessDaysBetween(from, to))
      );
    case "prefixed":
      return yearlyFactor(terms.rate, businessDaysBetween(from, to));
    case "ipca": {
      // Do mês pela metade conta a parte que já passou, em dias úteis.
      const sinceFirstDay = (date: IsoDate) => {
        const start = firstDay(monthOf(date));
        const whole = businessDaysBetween(start, addDays(start, daysInMonth(monthOf(date))));
        return (1 + lookup(rates.ipca, start, FALLBACK_RATES.ipca) / 100) ** (businessDaysBetween(start, date) / whole);
      };
      const months = monthlyIndexFactor(rates.ipca, FALLBACK_RATES.ipca, monthOf(from), monthOf(to), 1);
      return yearlyFactor(terms.rate, businessDaysBetween(from, to)) * months * (sinceFirstDay(to) / sinceFirstDay(from));
    }
    case "savings": {
      const start = anniversaryOf(from);
      if (to <= start) return 1;
      return monthlyIndexFactor(rates.savings, FALLBACK_RATES.savings, monthOf(start), monthOf(lastAnniversary(start, to)), dayOf(start));
    }
    case "manual":
      return 1;
  }
}

/**
 * O preço de uma cota, como num fundo. Quem rende é ele, uma vez para todos os lotes: refazer a conta
 * de cada lote a cada movimento levaria minutos num investimento de muitos anos.
 */
interface Quota {
  price: number;
  /** Até quando já rendeu. */
  since: IsoDate;
  /** Quando rende de novo. Na poupança, só no aniversário. */
  next: IsoDate;
}

interface Lot {
  date: IsoDate;
  principal: number;
  units: number;
  quota: Quota;
}
const worth = (lot: Lot): number => lot.units * lot.quota.price;

/** Posição de um investimento em `today`. */
export const valuePosition = (terms: InvestmentTerms, entries: InvestmentEntry[], today: IsoDate, rates: RateTable): Position =>
  positionsAt(terms, entries, [today], rates)[0];

/**
 * A posição em cada uma das datas, da mais antiga para a mais nova. Cada aplicação vira um lote com a
 * própria idade; resgates consomem primeiro os lotes mais antigos, que é como os bancos calculam o imposto.
 */
export function positionsAt(terms: InvestmentTerms, entries: InvestmentEntry[], dates: readonly IsoDate[], rates: RateTable): Position[] {
  const ordered = [...entries].sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b));
  const savings = terms.indexer === "savings";
  const quotas: Quota[] = [];
  let lots: Lot[] = [];

  const advance = (to: IsoDate) => {
    for (const quota of quotas) {
      if (to < quota.next) continue;
      quota.price *= growthFactor(terms, quota.since, to, rates);
      quota.since = savings ? lastAnniversary(quota.since, to) : to;
      quota.next = savings ? addMonths(quota.since, 1) : to;
    }
  };
  const buy = (date: IsoDate, principal: number, gross: number) => {
    const since = savings ? anniversaryOf(date) : date;
    let quota = quotas.find((q) => q.since === since);
    if (!quota) quotas.push((quota = { price: 1, since, next: savings ? addMonths(since, 1) : since }));
    lots.push({ date, principal, units: gross / quota.price, quota });
  };
  const apply = ({ kind, amount, date }: InvestmentEntry) => {
    if (kind === "deposit") {
      buy(date, amount, amount);
    } else if (kind === "valuation") {
      let gross = 0;
      for (const lot of lots) gross += worth(lot);
      if (gross > 0) for (const lot of lots) lot.units *= amount / gross;
      else if (amount > 0) buy(date, 0, amount);
    } else {
      let left = amount;
      for (const lot of lots) {
        if (left <= 0) break;
        const gross = worth(lot);
        const taken = Math.min(gross, left);
        const kept = gross > 0 ? 1 - taken / gross : 0;
        lot.principal *= kept;
        lot.units *= kept;
        left -= taken;
      }
      lots = lots.filter((lot) => worth(lot) > 0.5);
    }
  };

  let done = 0;
  return dates.map((today) => {
    for (; done < ordered.length && ordered[done].date <= today; done++) {
      advance(ordered[done].date);
      apply(ordered[done]);
    }
    advance(today);
    return summarize(terms.kind, lots, today);
  });
}

function summarize(kind: InvestmentKind, lots: readonly Lot[], today: IsoDate): Position {
  let invested = 0;
  let gross = 0;
  let iof = 0;
  let tax = 0;
  let taxKnown = true;
  for (const lot of lots) {
    const value = worth(lot);
    invested += lot.principal;
    gross += value;
    const gain = Math.max(0, value - lot.principal);
    const lotIof = gain * iofRate(kind, lot.date, today);
    const rate = incomeTaxRate(kind, lot.date, today);
    if (rate === null) taxKnown = false;
    iof += lotIof;
    tax += (gain - lotIof) * (rate ?? 0);
  }

  const rounded = { invested: Math.round(invested), gross: Math.round(gross), iof: Math.round(iof), tax: Math.round(tax) };
  return {
    ...rounded,
    gain: rounded.gross - rounded.invested,
    net: rounded.gross - rounded.iof - rounded.tax,
    taxKnown,
  };
}

/** No mesmo dia: primeiro aplica, depois resgata, depois confere o valor. */
const order = (entry: InvestmentEntry): number => ({ deposit: 0, withdrawal: 1, valuation: 2 })[entry.kind];

/** CDI ao ano a partir da taxa diária publicada pelo Banco Central. */
export const annualRate = (daily: number): number => ((1 + daily / 100) ** 252 - 1) * 100;

/**
 * Quanto a pessoa costuma aplicar por mês: o valor do meio dos últimos três meses, para uma aplicação
 * grande e avulsa não parecer hábito. Os meses antes da primeira não contam, nem o que não saiu de uma conta.
 */
export function usualDeposit(entries: Array<InvestmentEntry & { walletId: string | null }>, today: IsoDate): Cents {
  const made = entries.filter((e) => e.kind === "deposit" && e.walletId !== null);
  if (made.length === 0) return 0;
  const first = monthOf(made.map((e) => e.date).sort()[0]);
  const totals = [3, 2, 1]
    .map((n) => shiftMonth(monthOf(today), -n))
    .filter((month) => month >= first)
    .map((month) => sum(made.filter((e) => monthOf(e.date) === month).map((e) => e.amount)))
    .sort((a, b) => a - b);
  return totals[Math.floor((totals.length - 1) / 2)] ?? 0;
}

export interface GrowthPoint {
  month: number;
  deposited: Cents;
  net: Cents;
}

/** Imposto da simulação: tabela regressiva, os 5% das letras novas ou nada. */
export type SimulatedTax = "regressive" | "reduced" | "none";

/** Simulação de aportes mensais a uma taxa constante, já descontando o imposto. */
export function simulateGrowth(input: {
  initial: Cents;
  monthly: Cents;
  yearlyRate: number;
  months: number;
  tax: SimulatedTax;
}): GrowthPoint[] {
  const { initial, monthly, yearlyRate, months, tax } = input;
  const factor = (1 + yearlyRate / 100) ** (1 / 12);
  const points: GrowthPoint[] = [];
  for (let month = 0; month <= months; month++) {
    let net = 0;
    let deposited = 0;
    for (let start = 0; start <= month; start++) {
      const amount = start === 0 ? initial : monthly;
      if (amount <= 0) continue;
      const age = month - start;
      const gain = amount * (factor ** age - 1);
      const days = age * 30.4375;
      const rate = tax === "none" ? 0 : tax === "reduced" ? 0.05 : days <= 180 ? 0.225 : days <= 360 ? 0.2 : days <= 720 ? 0.175 : 0.15;
      deposited += amount;
      net += amount + gain * (1 - rate);
    }
    points.push({ month, deposited, net: Math.round(net) });
  }
  return points;
}

/**
 * À vista ou parcelado: quanto custa hoje cada opção, se o dinheiro das
 * parcelas ficar rendendo até a data de cada uma.
 */
export function compareCashAndInstallments(input: {
  cashPrice: Cents;
  installmentTotal: Cents;
  count: number;
  /** Rendimento líquido do dinheiro parado, em % ao mês. */
  monthlyRate: number;
  /** Primeira parcela daqui a quantos meses (0 = na hora). */
  firstIn: number;
}): { presentValue: Cents; better: "cash" | "installments"; difference: Cents; breakEvenDiscount: number } {
  const { cashPrice, installmentTotal, count, monthlyRate, firstIn } = input;
  const each = installmentTotal / count;
  let present = 0;
  for (let i = 0; i < count; i++) present += each / (1 + monthlyRate / 100) ** (firstIn + i);
  const presentValue = Math.round(present);
  return {
    presentValue,
    better: cashPrice <= presentValue ? "cash" : "installments",
    difference: Math.abs(presentValue - cashPrice),
    breakEvenDiscount: installmentTotal > 0 ? 1 - presentValue / installmentTotal : 0,
  };
}
