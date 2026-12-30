import { describe, expect, it } from "vitest";
import { closedMonths, monthlyFlow, runningBalance, weekdaySpending } from "@/domain/analysis";
import type { LedgerEntry } from "@/domain/types";

let n = 0;
const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  key: `k${n++}`, transactionId: "t", depositId: null, kind: "expense", description: "x", amount: 1000, date: "2026-11-10", walletId: "w", categoryId: null, method: "pix",
  status: "done", recurringId: null, occurrenceDate: null, onCard: false, invoiceMonth: null, notes: null, installment: null, ...over,
} as LedgerEntry);

describe("fluxo por mês", () => {
  const entries = [
    entry({ kind: "income", amount: 500_000, date: "2026-10-05" }),
    entry({ amount: 120_000, recurringId: "r", date: "2026-10-10" }),
    entry({ amount: 30_000, installment: { groupId: "g", number: 1, count: 3 }, date: "2026-10-12" }),
    entry({ amount: 8_000, date: "2026-10-13" }),
    entry({ amount: 9_900, date: "2026-12-01" }),
    entry({ amount: 7_700, date: "2025-01-01" }),
    // Investir não é gastar.
    entry({ kind: "investment", amount: 60_000, transactionId: null, depositId: "d", recurringId: "cdb", date: "2026-10-20" }),
  ];
  const flows = monthlyFlow(entries, ["2026-10", "2026-11", "2026-12"]);

  it("divide o gasto entre fixo, parcelado e dia a dia, sem perder nada", () => {
    expect(flows[0]).toEqual({ month: "2026-10", income: 500_000, expense: 158_000, fixed: 120_000, installments: 30_000, daily: 8_000 });
    for (const f of flows) expect(f.fixed + f.installments + f.daily).toBe(f.expense);
  });
  it("mês sem movimento fica zerado e o de fora do período não entra", () => {
    expect(flows[1]).toMatchObject({ income: 0, expense: 0 });
    expect(flows.reduce((total, f) => total + f.expense, 0)).toBe(167_900);
  });
  it("a média só usa meses fechados, com movimento e anotados por inteiro", () => {
    const closed = (since: string | null) => closedMonths(flows, "2026-12-25", since).map((f) => f.month);
    for (const since of [null, "2026-07-20", "2026-10-02"]) expect(closed(since), String(since)).toEqual(["2026-10"]);
    // Começou no dia 13: o que veio antes, como o aluguel do dia 10, só foi cadastrado com data antiga.
    expect(closed("2026-10-13")).toEqual([]);
  });
});

describe("dia da semana", () => {
  it("divide pelo número de dias, inclusive os sem gasto, e ignora fixos", () => {
    // Novembro de 2026 começa num domingo e tem cinco domingos.
    const entries = [entry({ amount: 5_000, date: "2026-11-01" }), entry({ amount: 5_000, date: "2026-11-08" }), entry({ amount: 99_000, date: "2026-11-15", recurringId: "r" })];
    expect(weekdaySpending(entries, "2026-11-01", "2026-11-30")).toEqual([2_000, 0, 0, 0, 0, 0, 0]);
  });
});

describe("saldo acumulado", () => {
  it("soma o que veio antes do período ao primeiro mês", () => {
    expect(runningBalance(10_000, new Map([["2026-08", 5_000], ["2026-10", -2_000], ["2026-12", 1_000]]), ["2026-10", "2026-11", "2026-12"])).toEqual([13_000, 13_000, 14_000]);
  });
});
