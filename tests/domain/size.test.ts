import { describe, expect, it } from "vitest";
import { addDays, diffDays, lastDay, monthRange, shiftMonth } from "@/domain/dates";
import { matchRows } from "@/domain/import/match";
import { INDEXERS, positionsAt, type InvestmentEntry, type RateTable } from "@/domain/investments";
import { buildLedger, type LedgerRecurring } from "@/domain/ledger";

// Uma conta cheia até o limite não pode prender o servidor, que é de todas. Cada caso leva menos de um segundo num
// computador comum, e a folga é grande: o que se pega aqui é conta que volta a crescer com o quadrado do tamanho.
const PATIENCE_MS = 8_000;
function quickly<T>(work: () => T): T {
  const start = performance.now();
  const result = work();
  expect(performance.now() - start).toBeLessThan(PATIENCE_MS);
  return result;
}

const START = "1990-01-01";
const DAYS = diffDays(START, "2027-01-01");
const daily = (value: number) => new Map(Array.from({ length: DAYS }, (_, i) => [addDays(START, i), value] as const));
const rates: RateTable = { cdi: daily(0.05), selic: daily(0.05), savings: daily(0.6), ipca: new Map(monthRange("1990-01", 444).map((month) => [`${month}-01`, 0.4])) };
const ENDS = monthRange(shiftMonth("2026-12", -11), 12).map(lastDay);
/** O valor informado cresce junto com o que entrou, para nenhuma aplicação sumir e todas pesarem na conta. */
const KINDS: Array<(i: number) => Omit<InvestmentEntry, "date">> = [
  () => ({ kind: "deposit", amount: 10_000 }), () => ({ kind: "withdrawal", amount: 10 }),
  () => ({ kind: "deposit", amount: 10_000 }), (i) => ({ kind: "valuation", amount: 10_000 * i }),
];
const moves = (length: number): InvestmentEntry[] =>
  Array.from({ length }, (_, i) => ({ ...KINDS[i % 4](i), date: addDays(START, Math.floor((i * DAYS) / length)) }));

const weekly = Array.from({ length: 200 }, (_, i): LedgerRecurring => ({
  id: `fixo-${i}`, kind: "expense", description: `Conta número ${i % 50} da casa`, amount: 1_000 + i, walletId: "conta", categoryId: null, method: "pix",
  paused: false, frequency: "weekly", startDate: START, endDate: null,
}));
const tenYears = () => buildLedger({ from: "2017-01-01", to: "2026-12-31", today: "2026-12-31", transactions: [], recurring: weekly, settled: new Set(), cards: new Map() });

describe("uma conta cheia até o limite não prende o servidor", () => {
  it.each(INDEXERS)("%s: dez mil movimentos desde 1990, vistos em doze meses", (indexer) => {
    const entries = moves(10_000);
    expect(quickly(() => positionsAt({ kind: "cdb", indexer, rate: 5 }, entries, ENDS, rates))).toHaveLength(12);
  });

  it("duzentos investimentos antigos, cada um com um percentual do CDI", () => {
    const entries = moves(50);
    quickly(() => {
      for (let i = 0; i < 200; i++) positionsAt({ kind: "cdb", indexer: "cdi", rate: 90 + i / 10 }, entries, ENDS, rates);
    });
  });

  it("dez anos de duzentos fixos por semana, e um extrato de três mil linhas contra eles", () => {
    const entries = quickly(tenYears);
    expect(entries.length).toBeGreaterThan(104_000);
    const expected = entries.map((e) => ({ recurringId: e.recurringId!, date: e.date, kind: "expense" as const, description: e.description, amount: e.amount }));
    const rows = Array.from({ length: 3_000 }, (_, i) => ({ key: `${i}`, date: addDays("2017-01-01", (i * 7) % 3_640), description: `CONTA NUMERO ${i % 90}`, amount: -(900 + (i % 400)) }));
    expect(quickly(() => matchRows(rows, [], expected)).filter((m) => m.state === "fixed").length).toBeGreaterThan(1_000);
  });

  it("três mil linhas iguais contra cinquenta mil lançamentos iguais do mesmo dia", () => {
    const known = Array.from({ length: 50_000 }, (_, i) => ({ id: `${i}`, description: "Café", effect: -500, date: "2026-12-10", importKey: null }));
    const rows = Array.from({ length: 3_000 }, (_, i) => ({ key: `${i}`, date: "2026-12-10", description: "CAFE", amount: -500 }));
    expect(quickly(() => matchRows(rows, known, [])).every((m) => m.state === "similar")).toBe(true);
  });
});
