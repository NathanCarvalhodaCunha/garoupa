import { describe, expect, it } from "vitest";
import { addDays, addMonths, dayOf, firstDay, monthOf, shiftMonth, type IsoDate } from "@/domain/dates";
import { businessDaysBetween } from "@/domain/holidays";
import {
  annualRate, compareCashAndInstallments, growthFactor, incomeTaxRate, INDEXERS, iofRate, positionsAt, simulateGrowth, usualDeposit, valuePosition,
  type InvestmentEntry, type RateTable,
} from "@/domain/investments";

const flat = (from: string, days: number, value: number) =>
  new Map(Array.from({ length: days }, (_, i) => [addDays(from, i), value] as const));
const rates: RateTable = { cdi: flat("2025-01-01", 900, 0.05), selic: flat("2025-01-01", 900, 0.05) };
const cdb = { kind: "cdb", indexer: "cdi", rate: 100 } as const;
/** Sorteio com semente fixa: um caso que falha volta igual. */
function dice(seed: number) {
  let state = seed;
  return (below: number) => (state = (state * 48_271) % 2_147_483_647) % below;
}

describe("rendimento", () => {
  it("CDI acumula só em dias úteis", () => {
    const days = businessDaysBetween("2026-01-05", "2026-07-06");
    expect(growthFactor(cdb, "2026-01-05", "2026-07-06", rates)).toBeCloseTo(1.0005 ** days, 10);
    expect(growthFactor({ ...cdb, rate: 110 }, "2026-01-05", "2026-01-06", rates)).toBeCloseTo(1.00055, 10);
    // Aplicar na sexta e olhar no domingo rende um dia só.
    expect(growthFactor(cdb, "2026-01-09", "2026-01-11", rates)).toBeCloseTo(1.0005, 10);
  });

  it("prefixado de 12% rende 12% em 252 dias úteis", () => {
    expect(businessDaysBetween("2025-01-01", "2026-01-01")).toBe(252);
    expect(growthFactor({ kind: "treasury", indexer: "prefixed", rate: 12 }, "2025-01-01", "2026-01-01", {})).toBeCloseTo(1.12, 10);
  });

  it("IPCA soma a inflação do mês com a taxa", () => {
    const ipca = new Map([["2025-01-01", 1], ["2025-02-01", 0.5]]);
    const factor = growthFactor({ kind: "treasury", indexer: "ipca", rate: 0 }, "2025-01-01", "2025-03-01", { ipca });
    expect(factor).toBeCloseTo(1.01 * 1.005, 10);
  });

  it("poupança só rende no aniversário", () => {
    const savings = flat("2026-01-01", 200, 0.6);
    const terms = { kind: "savings", indexer: "savings", rate: 0 } as const;
    expect(growthFactor(terms, "2026-01-10", "2026-02-09", { savings })).toBe(1);
    expect(growthFactor(terms, "2026-01-10", "2026-02-10", { savings })).toBeCloseTo(1.006, 10);
    expect(growthFactor(terms, "2026-01-31", "2026-02-28", { savings })).toBe(1);
    expect(growthFactor(terms, "2026-01-31", "2026-03-01", { savings })).toBeCloseTo(1.006, 10);
  });

  it("poupança e IPCA seguem mês a mês, também antes da primeira taxa e depois da última", () => {
    const roll = dice(7);
    const savings = new Map(Array.from({ length: 200 }, (_, i) => [addDays("2026-01-10", i), (30 + roll(50)) / 100] as const));
    const ipca = new Map(Array.from({ length: 7 }, (_, i) => [addMonths("2026-01-01", i), (roll(150) - 30) / 100] as const));
    const known = (series: Map<IsoDate, number>, date: IsoDate) => [...series].findLast(([day]) => day <= date)?.[1] ?? [...series][0][1];
    for (let round = 0; round < 300; round++) {
      const from = addDays("2025-06-01", roll(500));
      const to = addDays(from, roll(700));
      let expected = 1;
      let day = dayOf(from) > 28 ? firstDay(shiftMonth(monthOf(from), 1)) : from;
      for (; addMonths(day, 1) <= to; day = addMonths(day, 1)) expected *= 1 + known(savings, day) / 100;
      expect(growthFactor({ kind: "savings", indexer: "savings", rate: 0 }, from, to, { savings })).toBeCloseTo(expected, 10);

      const [start, end] = [firstDay(monthOf(from)), firstDay(monthOf(to))];
      expected = 1;
      for (let month = start; month < end; month = addMonths(month, 1)) expected *= 1 + known(ipca, month) / 100;
      expect(growthFactor({ kind: "treasury", indexer: "ipca", rate: 0 }, start, end, { ipca })).toBeCloseTo(expected, 10);
    }
  });

  it("continua com a última taxa quando faltam dias", () => {
    const short = { cdi: new Map([["2026-01-05", 0.04]]) };
    expect(growthFactor(cdb, "2026-01-05", "2026-01-08", short)).toBeCloseTo(1.0004 ** 3, 10);
  });

  it("converte a taxa diária para o ano", () => expect(annualRate(0.050788)).toBeCloseTo(13.65, 2));
});

describe("impostos", () => {
  it("segue a tabela regressiva pelos dias corridos", () => {
    const at = (days: number) => incomeTaxRate("cdb", "2025-01-01", addDays("2025-01-01", days));
    expect([180, 181, 360, 361, 720, 721].map(at)).toEqual([0.225, 0.2, 0.2, 0.175, 0.175, 0.15]);
  });

  it("LCI e LCA: isentas até 2026, 5% a partir de 2027", () => {
    expect(incomeTaxRate("lci_lca", "2026-12-31", "2028-01-01")).toBe(0);
    expect(incomeTaxRate("lci_lca", "2027-01-01", "2028-01-01")).toBe(0.05);
    expect(incomeTaxRate("savings", "2027-01-01", "2028-01-01")).toBe(0);
    expect(incomeTaxRate("stock", "2027-01-01", "2028-01-01")).toBeNull();
  });

  it("cobra IOF só antes de 30 dias", () => {
    const at = (days: number) => iofRate("cdb", "2026-01-01", addDays("2026-01-01", days));
    expect([0, 1, 15, 29, 30].map(at)).toEqual([0, 0.96, 0.5, 0.03, 0]);
    expect(iofRate("lci_lca", "2026-01-01", "2026-01-05")).toBe(0);
  });
});

describe("posição", () => {
  it("calcula bruto, imposto e líquido de um CDB", () => {
    const p = valuePosition(cdb, [{ kind: "deposit", amount: 1_000_000, date: "2026-01-05" }], "2026-07-06", rates);
    const gross = Math.round(1_000_000 * 1.0005 ** businessDaysBetween("2026-01-05", "2026-07-06"));
    expect(p.gross).toBe(gross);
    expect(p.tax).toBe(Math.round((gross - 1_000_000) * 0.2));
    expect(p).toMatchObject({ invested: 1_000_000, iof: 0, net: p.gross - p.tax, taxKnown: true });
  });

  it("cada aplicação tem a própria idade", () => {
    const entries = [
      { kind: "deposit", amount: 100_000, date: "2025-01-06" },
      { kind: "deposit", amount: 100_000, date: "2026-07-01" },
    ] as const;
    const old = valuePosition(cdb, [entries[0]], "2026-07-10", rates);
    const recent = valuePosition(cdb, [entries[1]], "2026-07-10", rates);
    const both = valuePosition(cdb, [...entries], "2026-07-10", rates);
    expect(both.gross).toBeCloseTo(old.gross + recent.gross, -1);
    expect(both.tax).toBeCloseTo(old.tax + recent.tax, -1);
    expect(recent.iof).toBeGreaterThan(0);
  });

  it("na poupança, um depósito novo não muda o aniversário do antigo", () => {
    const savings = flat("2026-01-01", 200, 0.6);
    const terms = { kind: "savings", indexer: "savings", rate: 0 } as const;
    const p = valuePosition(terms, [
      { kind: "deposit", amount: 100_000, date: "2026-01-10" },
      { kind: "deposit", amount: 100_000, date: "2026-02-05" },
    ], "2026-02-12", { savings });
    expect(p).toMatchObject({ gross: 200_600, tax: 0, net: 200_600 });
  });

  it("resgate tira primeiro do dinheiro mais antigo", () => {
    const manual = { kind: "cdb", indexer: "manual", rate: 0 } as const;
    const p = valuePosition(manual, [
      { kind: "deposit", amount: 1000, date: "2025-01-01" },
      { kind: "deposit", amount: 1000, date: "2026-01-01" },
      { kind: "withdrawal", amount: 1500, date: "2026-02-01" },
    ], "2026-03-01", {});
    expect(p).toMatchObject({ invested: 500, gross: 500, gain: 0 });
    const all = valuePosition(manual, [{ kind: "deposit", amount: 1000, date: "2025-01-01" }, { kind: "withdrawal", amount: 1000, date: "2025-02-01" }], "2026-01-01", {});
    expect(all).toMatchObject({ invested: 0, gross: 0, net: 0 });
  });

  it.each(INDEXERS)("%s: a posição em várias datas é a mesma de calcular uma por vez", (indexer) => {
    const roll = dice(INDEXERS.indexOf(indexer) + 11);
    const all: RateTable = { ...rates, savings: flat("2025-01-01", 900, 0.6), ipca: new Map([["2025-01-01", 0.4], ["2025-09-01", -0.1], ["2026-03-01", 0.9]]) };
    for (let round = 0; round < 25; round++) {
      const entries: InvestmentEntry[] = Array.from({ length: 1 + roll(25) }, () => ({
        kind: (["deposit", "deposit", "withdrawal", "valuation"] as const)[roll(4)], amount: 1 + roll(500_000), date: addDays("2025-01-01", roll(800)),
      }));
      const dates = Array.from({ length: 6 }, (_, i) => addDays("2025-02-01", i * 160 + roll(160)));
      const terms = { kind: indexer === "savings" ? "savings" : "cdb", indexer, rate: indexer === "cdi" ? 105 : 6.5 } as const;
      expect(positionsAt(terms, entries, dates, all)).toEqual(dates.map((date) => valuePosition(terms, entries, date, all)));
    }
  });

  it("valor informado substitui o calculado e ignora o futuro", () => {
    const stock = { kind: "stock", indexer: "manual", rate: 0 } as const;
    const p = valuePosition(stock, [
      { kind: "deposit", amount: 50_000, date: "2026-01-02" },
      { kind: "valuation", amount: 62_000, date: "2026-06-01" },
      { kind: "deposit", amount: 10_000, date: "2026-07-01" },
      { kind: "valuation", amount: 1, date: "2027-01-01" },
    ], "2026-08-01", {});
    expect(p).toMatchObject({ invested: 60_000, gross: 72_000, gain: 12_000, taxKnown: false });
  });
});

describe("quanto a pessoa costuma aplicar", () => {
  const deposits = (...list: Array<[date: string, amount: number]>) => list.map(([date, amount]) => ({ kind: "deposit" as const, amount, date, walletId: "conta" as string | null }));

  it("quem começou há pouco não vê o costume dividido por três", () => {
    const made = deposits(["2027-01-05", 50_000], ["2027-02-05", 50_000], ["2027-03-05", 50_000], ["2027-04-05", 50_000]);
    for (const today of ["2027-02-20", "2027-03-20", "2027-04-20"]) expect(usualDeposit(made, today), today).toBe(50_000);
    expect(usualDeposit(made, "2027-01-20")).toBe(0);
    expect(usualDeposit([], "2027-01-20")).toBe(0);
  });

  it("uma aplicação grande e avulsa não vira hábito", () => {
    const made = deposits(["2027-01-05", 20_000], ["2027-02-05", 20_000], ["2027-02-10", 900_000], ["2027-03-05", 20_000]);
    expect(usualDeposit(made, "2027-04-20")).toBe(20_000);
    expect(usualDeposit(deposits(["2027-01-05", 900_000]), "2027-04-20")).toBe(0);
  });

  it("resgate, valor informado e o que não saiu de uma conta ficam de fora", () => {
    const made = deposits(["2027-01-05", 50_000]);
    expect(usualDeposit([...made, { ...made[0], kind: "withdrawal" }, { ...made[0], kind: "valuation" }, { ...made[0], walletId: null }], "2027-02-20")).toBe(50_000);
    expect(usualDeposit([{ ...made[0], walletId: null }], "2027-02-20")).toBe(0);
  });
});

describe("simuladores", () => {
  it("juros compostos com e sem imposto", () => {
    const points = simulateGrowth({ initial: 100_000, monthly: 0, yearlyRate: 10, months: 12, tax: "none" });
    expect(points).toHaveLength(13);
    expect(points[12]).toEqual({ month: 12, deposited: 100_000, net: 110_000 });
    expect(simulateGrowth({ initial: 100_000, monthly: 0, yearlyRate: 10, months: 36, tax: "regressive" })[36].net).toBe(Math.round(100_000 + 33_100 * 0.85));
    expect(simulateGrowth({ initial: 100_000, monthly: 0, yearlyRate: 10, months: 36, tax: "reduced" })[36].net).toBe(Math.round(100_000 + 33_100 * 0.95));
    expect(simulateGrowth({ initial: 0, monthly: 10_000, yearlyRate: 0, months: 6, tax: "regressive" })[6]).toEqual({ month: 6, deposited: 60_000, net: 60_000 });
  });

  it("à vista ou parcelado", () => {
    const noInterest = compareCashAndInstallments({ cashPrice: 120_000, installmentTotal: 120_000, count: 12, monthlyRate: 1, firstIn: 1 });
    expect(noInterest.better).toBe("installments");
    expect(noInterest.presentValue).toBe(112_551);
    expect(compareCashAndInstallments({ cashPrice: 108_000, installmentTotal: 120_000, count: 12, monthlyRate: 1, firstIn: 1 }).better).toBe("cash");
    expect(compareCashAndInstallments({ cashPrice: 1000, installmentTotal: 1000, count: 2, monthlyRate: 0, firstIn: 0 }).difference).toBe(0);
  });
});
