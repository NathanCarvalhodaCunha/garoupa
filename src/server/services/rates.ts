import { and, eq, gte, max, sql } from "drizzle-orm";
import { addDays, addMonths, firstDay, minDate, monthOf, shiftMonth, type IsoDate } from "../../domain/dates";
import { annualRate, FALLBACK_RATES, type RateSeries, type RateTable } from "../../domain/investments";
import type { Db } from "../db/client";
import { marketRate, marketRateSync } from "../db/schema";

/** Códigos das séries no SGS, o sistema de dados abertos do Banco Central. */
const SGS_CODE: Record<RateSeries, number> = { cdi: 12, selic: 11, ipca: 433, savings: 195 };
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;
const RETRY_MS = 60_000;

const toBr = (date: IsoDate) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** O SGS aceita no máximo 10 anos por consulta nas séries diárias. */
function windows(from: IsoDate, to: IsoDate): Array<[IsoDate, IsoDate]> {
  const result: Array<[IsoDate, IsoDate]> = [];
  for (let start = from; start <= to; ) {
    const end = minDate(addDays(addMonths(start, 9 * 12), -1), to);
    result.push([start, end]);
    start = addDays(end, 1);
  }
  return result;
}

export type RateFetcher = (series: RateSeries, from: IsoDate, to: IsoDate) => Promise<Array<{ date: IsoDate; value: number }>>;

export const fetchFromCentralBank: RateFetcher = async (series, from, to) => {
  const chunks = await Promise.all(
    windows(from, to).map(async ([start, end]) => {
      const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SGS_CODE[series]}/dados?formato=json&dataInicial=${toBr(start)}&dataFinal=${toBr(end)}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
      // Sem dados no período, o SGS responde 404 em vez de lista vazia.
      if (response.status === 404) return [];
      if (!response.ok) throw new Error(`Banco Central respondeu ${response.status}`);
      return (await response.json()) as Array<{ data: string; valor: string }>;
    }),
  );
  return chunks
    .flat()
    .map((row) => ({ date: row.data.split("/").reverse().join("-"), value: Number(row.valor) }))
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.value));
};

/**
 * Até quando cada pedido que falhou espera antes de ser repetido, para não travar cada página. É um por
 * pedido porque o de uma pessoa só, como o de quem diz ter aplicado em 1990, não pode parar as taxas de todas.
 */
const paused = new Map<string, number>();

/** Atualiza a série se estiver velha ou não cobrir a data pedida. Devolve falso enquanto espera para repetir. */
async function refresh(db: Db, series: RateSeries, since: IsoDate, today: IsoDate, fetcher: RateFetcher): Promise<boolean> {
  const [sync] = await db.select().from(marketRateSync).where(eq(marketRateSync.series, series));
  const covered = sync && sync.since <= since;
  if (covered && Date.now() - sync.checkedAt.getTime() < MAX_AGE_MS) return true;

  let from = since;
  if (covered) {
    const [last] = await db.select({ date: max(marketRate.date) }).from(marketRate).where(eq(marketRate.series, series));
    // Relê a última semana porque o Banco Central às vezes corrige valores recentes.
    if (last.date) from = series === "ipca" ? addMonths(last.date, -1) : addDays(last.date, -7);
  }
  const request = `${series} ${from}`;
  if (Date.now() < (paused.get(request) ?? 0)) return false;
  const rows = await fetcher(series, from, today).catch((error: unknown) => {
    paused.set(request, Date.now() + RETRY_MS);
    throw error;
  });
  paused.delete(request);
  const unique = [...new Map(rows.map((row) => [row.date, { series, ...row }])).values()];
  for (let i = 0; i < unique.length; i += 1000) {
    await db
      .insert(marketRate)
      .values(unique.slice(i, i + 1000))
      .onConflictDoUpdate({ target: [marketRate.series, marketRate.date], set: { value: sql`excluded.value` } });
  }
  const values = { since: covered ? sync.since : since, checkedAt: new Date() };
  await db.insert(marketRateSync).values({ series, ...values }).onConflictDoUpdate({ target: marketRateSync.series, set: values });
  return true;
}

/** As taxas pedidas, atualizadas quando dá. Falha de rede não derruba a tela. */
export async function loadRates(
  db: Db,
  needs: Partial<Record<RateSeries, IsoDate>>,
  today: IsoDate,
  fetcher: RateFetcher = fetchFromCentralBank,
): Promise<{ rates: RateTable; updated: boolean }> {
  const wanted = Object.entries(needs).map(
    ([series, since]) => [series as RateSeries, firstDay(monthOf(since))] as const,
  );
  const results = await Promise.allSettled(wanted.map(([series, since]) => refresh(db, series, since, today, fetcher)));
  const failure = results.find((r) => r.status === "rejected");
  // A tela segue com as taxas guardadas. Sem este registro, ninguém saberia por que elas pararam.
  if (failure) console.error("As taxas do Banco Central não foram atualizadas:", failure.reason);
  const updated = results.every((r) => r.status === "fulfilled" && r.value);

  const rates: RateTable = {};
  for (const [series, since] of wanted) {
    const rows = await db
      .select({ date: marketRate.date, value: marketRate.value })
      .from(marketRate)
      .where(and(eq(marketRate.series, series), gte(marketRate.date, since)));
    rates[series] = new Map(rows.map((row) => [row.date, row.value]));
  }
  return { rates, updated };
}

/** CDI atual em % ao ano, para simulações. */
export async function currentCdi(db: Db, today: IsoDate, fetcher?: RateFetcher): Promise<number> {
  const { rates } = await loadRates(db, { cdi: addDays(today, -30) }, today, fetcher);
  const values = [...(rates.cdi ?? new Map<IsoDate, number>())].sort(([a], [b]) => a.localeCompare(b));
  return annualRate(values.at(-1)?.[1] ?? FALLBACK_RATES.cdi);
}

export interface ReferenceRates {
  /** Tudo em % ao ano. */
  cdi: number;
  /** Inflação acumulada nos últimos 12 meses publicados. */
  ipca: number;
  savings: number;
  updated: boolean;
}

/** Taxas de hoje para as simulações. */
export async function referenceRates(db: Db, today: IsoDate, fetcher?: RateFetcher): Promise<ReferenceRates> {
  const { rates, updated } = await loadRates(db, { cdi: addDays(today, -30), ipca: firstDay(shiftMonth(monthOf(today), -14)), savings: addDays(today, -30) }, today, fetcher);
  const last = (series: RateSeries, count: number) => {
    const values = [...(rates[series] ?? new Map<IsoDate, number>())].sort(([a], [b]) => a.localeCompare(b)).slice(-count).map(([, value]) => value);
    return values.length ? values : [FALLBACK_RATES[series]];
  };
  const inflation = last("ipca", 12);
  const compound = inflation.reduce((total, value) => total * (1 + value / 100), 1) ** (12 / inflation.length);
  return {
    cdi: annualRate(last("cdi", 1)[0]),
    ipca: (compound - 1) * 100,
    savings: ((1 + last("savings", 1)[0] / 100) ** 12 - 1) * 100,
    updated,
  };
}
