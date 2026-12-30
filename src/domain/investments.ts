import { addDays, addMonths, dayOf, daysInMonth, diffDays, firstDay, maxDate, minDate, monthOf, shiftMonth, type IsoDate, type MonthKey } from "./dates";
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
  /** Fator acumulado desde `first` até o começo de cada dia. */
  at: Map<IsoDate, number>;
  firstStep: number;
  lastStep: number;
}
const indexes = new WeakMap<Series, Map<number, DailyIndex>>();

function dailyIndex(series: Series, share: number): DailyIndex {
  let byShare = indexes.get(series);
  if (!byShare) indexes.set(series, (byShare = new Map()));
  let index = byShare.get(share);
  if (!index) {
    const keys = keysOf(series);
    const step = (value: number) => 1 + (value / 100) * share;
    const first = keys[0];
    const end = addDays(keys[keys.length - 1], 1);
    const at = new Map<IsoDate, number>();
    let last = series.get(first)!;
    let factor = 1;
    for (let day = first; day < end; day = addDays(day, 1)) {
      at.set(day, factor);
      if (!isBusinessDay(day)) continue;
      last = series.get(day) ?? last;
      factor *= step(last);
    }
    at.set(end, factor);
    byShare.set(share, (index = { first, end, at, firstStep: step(series.get(first)!), lastStep: step(last) }));
  }
  return index;
}

/** Rendimento diário acumulado em [from, to). Fora do período conhecido, repete a taxa da ponta. */
function dailyIndexFactor(series: Series | undefined, fallback: number, from: IsoDate, to: IsoDate, share: number): number {
  if (!series || series.size === 0) return (1 + (fallback / 100) * share) ** businessDaysBetween(from, to);
  const { first, end, at, firstStep, lastStep } = dailyIndex(series, share);
  const before = firstStep ** businessDaysBetween(from, minDate(to, first));
  const after = lastStep ** businessDaysBetween(maxDate(from, end), to);
  const start = maxDate(from, first);
  const stop = minDate(to, end);
  return before * (start < stop ? at.get(stop)! / at.get(start)! : 1) * after;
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
      let factor = yearlyFactor(terms.rate, businessDaysBetween(from, to));
      for (let month: MonthKey = monthOf(from); month <= monthOf(to); month = shiftMonth(month, 1)) {
        const start = firstDay(month);
        const end = addDays(start, daysInMonth(month));
        const inside = businessDaysBetween(from > start ? from : start, to < end ? to : end);
        const whole = businessDaysBetween(start, end);
        const index = lookup(rates.ipca, start, FALLBACK_RATES.ipca);
        factor *= (1 + index / 100) ** (inside / whole);
      }
      return factor;
    }
    case "savings": {
      // Poupança só rende na data de aniversário; dias 29, 30 e 31 contam como dia 1º.
      let anniversary = dayOf(from) > 28 ? firstDay(shiftMonth(monthOf(from), 1)) : from;
      let factor = 1;
      for (let next = addMonths(anniversary, 1); next <= to; next = addMonths(anniversary, 1)) {
        factor *= 1 + lookup(rates.savings, anniversary, FALLBACK_RATES.savings) / 100;
        anniversary = next;
      }
      return factor;
    }
    case "manual":
      return 1;
  }
}

interface Lot {
  date: IsoDate;
  principal: number;
  gross: number;
}

/**
 * Posição de um investimento em `today`. Cada aplicação vira um lote com a
 * própria idade; resgates consomem primeiro os lotes mais antigos, que é
 * como os bancos calculam o imposto.
 */
export function valuePosition(terms: InvestmentTerms, entries: InvestmentEntry[], today: IsoDate, rates: RateTable): Position {
  const ordered = entries.filter((e) => e.date <= today).sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b));
  let lots: Lot[] = [];
  let clock: IsoDate | null = null;

  const advance = (to: IsoDate) => {
    if (clock !== null && to > clock) {
      for (const lot of lots) {
        // Sempre medido desde a data do lote: na poupança é ela que define o aniversário.
        lot.gross *= growthFactor(terms, lot.date, to, rates) / growthFactor(terms, lot.date, clock, rates);
      }
    }
    clock = to;
  };

  for (const entry of ordered) {
    advance(entry.date);
    if (entry.kind === "deposit") {
      lots.push({ date: entry.date, principal: entry.amount, gross: entry.amount });
    } else if (entry.kind === "valuation") {
      const gross = lots.reduce((total, lot) => total + lot.gross, 0);
      if (gross > 0) for (const lot of lots) lot.gross *= entry.amount / gross;
      else if (entry.amount > 0) lots.push({ date: entry.date, principal: 0, gross: entry.amount });
    } else {
      let left = entry.amount;
      for (const lot of lots) {
        if (left <= 0) break;
        const taken = Math.min(lot.gross, left);
        lot.principal *= lot.gross > 0 ? 1 - taken / lot.gross : 0;
        lot.gross -= taken;
        left -= taken;
      }
      lots = lots.filter((lot) => lot.gross > 0.5);
    }
  }
  advance(today);

  let invested = 0;
  let gross = 0;
  let iof = 0;
  let tax = 0;
  let taxKnown = true;
  for (const lot of lots) {
    invested += lot.principal;
    gross += lot.gross;
    const gain = Math.max(0, lot.gross - lot.principal);
    const lotIof = gain * iofRate(terms.kind, lot.date, today);
    const rate = incomeTaxRate(terms.kind, lot.date, today);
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
