import { describe, expect, it, vi } from "vitest";
import { monthOutlook } from "@/domain/outlook";
import { firstDay, lastDay, shiftMonth } from "@/domain/dates";
import { tally, tallyBy } from "@/domain/ledger";
import { sum } from "@/domain/money";
import { listCategories, removeCategory, saveCategory } from "@/server/services/categories";
import { addGoalEntry, listGoals, saveGoal } from "@/server/services/goals";
import { addInvestmentEntry, listInvestmentMoves, listInvestments, saveInvestment, type InvestmentInput } from "@/server/services/investments";
import { loadHistory, loadLedger, loadMonth, savedInMonth } from "@/server/services/ledger";
import { currentCdi, loadRates, type RateFetcher } from "@/server/services/rates";
import { loadSample } from "@/server/services/sample";
import { createTransaction, saveTransfer } from "@/server/services/transactions";
import { listInvoices, listWallets } from "@/server/services/wallets";
import { newPerson, testDb } from "./helpers";

const offline: RateFetcher = async () => {
  throw new Error("sem internet");
};

const STOCKS: InvestmentInput = { name: "Ações", institution: null, kind: "stock", indexer: "manual", rate: 0, maturity: null };

describe("investimentos", () => {
  it("aporte sai da conta, conta como guardado e não vira gasto", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 100_000 }));
    const id = await saveInvestment(p.ctx, null, STOCKS);
    await addInvestmentEntry(p.ctx, id, { kind: "deposit", amount: 40_000, date: "2026-12-20", walletId: p.checking });
    expect(await p.balance(p.checking)).toBe(60_000);
    expect(await savedInMonth(p.ctx, "2026-12")).toBe(40_000);
    expect(tally(await loadMonth(p.ctx, "2026-12"), "expense").total).toBe(0);

    await addInvestmentEntry(p.ctx, id, { kind: "valuation", amount: 45_000, date: "2026-12-20", walletId: null });
    const { positions } = await listInvestments(p.ctx);
    expect(positions[0].position).toMatchObject({ invested: 40_000, gross: 45_000, gain: 5_000 });
    await expect(addInvestmentEntry(p.ctx, id, { kind: "withdrawal", amount: 45_001, date: "2026-12-20", walletId: p.checking })).rejects.toThrow("450,00");
    await addInvestmentEntry(p.ctx, id, { kind: "withdrawal", amount: 45_000, date: "2026-12-20", walletId: p.checking });
    expect(await p.balance(p.checking)).toBe(105_000);
  });

  it("o resgate precisa caber no que havia no dia dele", async () => {
    const p = await newPerson();
    const cdb = await saveInvestment(p.ctx, null, { ...STOCKS, name: "CDB", kind: "cdb", indexer: "prefixed", rate: 12 });
    const move = (id: string, kind: "deposit" | "withdrawal" | "valuation", amount: number, date: string) => addInvestmentEntry(p.ctx, id, { kind, amount, date, walletId: null });
    await move(cdb, "deposit", 50_000, "2026-12-10");
    await expect(move(cdb, "withdrawal", 10_000, "2026-12-05")).rejects.toThrow(/Em 05\/12\/2026 o investimento valia R\$\s0,00/);
    await move(cdb, "deposit", 50_000, "2026-12-16");
    await expect(move(cdb, "withdrawal", 60_000, "2026-12-14")).rejects.toThrow("valia");
    await move(cdb, "withdrawal", 40_000, "2026-12-14");

    // Na bolsa, o preço de um dia qualquer só a pessoa sabe. Antes da primeira compra, não havia nada.
    const stocks = await saveInvestment(p.ctx, null, STOCKS);
    await move(stocks, "deposit", 40_000, "2026-12-10");
    await move(stocks, "valuation", 90_000, "2026-12-18");
    await expect(move(stocks, "withdrawal", 10_000, "2026-12-05")).rejects.toThrow("valia");
    await move(stocks, "withdrawal", 60_000, "2026-12-15");
  });

  it("o que não saiu de uma conta não mexe no dinheiro do mês", async () => {
    const p = await newPerson();
    const id = await saveInvestment(p.ctx, null, STOCKS);
    await addInvestmentEntry(p.ctx, id, { kind: "deposit", amount: 40_000, date: "2026-12-10", walletId: null });
    expect(await savedInMonth(p.ctx, "2026-12")).toBe(0);
    await addInvestmentEntry(p.ctx, id, { kind: "deposit", amount: 7_000, date: "2026-12-11", walletId: p.checking });
    await addInvestmentEntry(p.ctx, id, { kind: "withdrawal", amount: 30_000, date: "2026-12-12", walletId: null });
    expect(await savedInMonth(p.ctx, "2026-12")).toBe(7_000);
  });

  it("aplicações e resgates avulsos explicam o saldo no extrato da conta", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 100_000, date: "2026-12-01" }));
    await saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 10_000, date: "2026-12-05", description: null, invoiceMonth: null });
    const id = await saveInvestment(p.ctx, null, STOCKS);
    for (const [kind, amount, date, walletId] of [["deposit", 40_000, "2026-12-10", p.checking], ["withdrawal", 15_000, "2026-12-15", p.checking], ["deposit", 900, "2026-12-16", p.cash], ["valuation", 80_000, "2026-12-17", null]] as const) {
      await addInvestmentEntry(p.ctx, id, { kind, amount, date, walletId });
    }
    const moves = await listInvestmentMoves(p.ctx, { walletId: p.checking, from: "2026-12-01", to: "2026-12-31" });
    expect(moves.map(({ kind, name, amount, date }) => [kind, name, amount, date])).toEqual([["withdrawal", "Ações", 15_000, "2026-12-15"], ["deposit", "Ações", 40_000, "2026-12-10"]]);
    expect(await p.balance(p.checking)).toBe(100_000 - 10_000 + sum(moves.map((m) => (m.kind === "deposit" ? -m.amount : m.amount))));
    expect(await listInvestmentMoves(p.ctx, { walletId: p.checking, from: "2026-12-11", to: "2026-12-14" })).toEqual([]);
  });
});

describe("metas", () => {
  it("guarda, retira e não deixa retirar mais do que tem", async () => {
    const p = await newPerson();
    const id = await saveGoal(p.ctx, null, { name: "Viagem", target: 100_000, deadline: "2027-05-31", color: "mico", investmentId: null });
    await addGoalEntry(p.ctx, id, 30_000, "2026-12-20");
    await addGoalEntry(p.ctx, id, -10_000, "2026-12-20");
    await expect(addGoalEntry(p.ctx, id, -20_001, "2026-12-20")).rejects.toThrow("200,00");
    expect((await listGoals(p.ctx))[0].plan.saved).toBe(20_000);
    expect(await savedInMonth(p.ctx, "2026-12")).toBe(20_000);
  });

  it("ligada a um investimento, acompanha o valor dele com o rendimento", async () => {
    const p = await newPerson();
    const investmentId = await saveInvestment(p.ctx, null, { name: "ETF", institution: null, kind: "etf", indexer: "manual", rate: 0, maturity: null });
    await addInvestmentEntry(p.ctx, investmentId, { kind: "deposit", amount: 50_000, date: "2026-11-01", walletId: null });
    await addInvestmentEntry(p.ctx, investmentId, { kind: "valuation", amount: 52_000, date: "2026-12-01", walletId: null });
    const goalId = await saveGoal(p.ctx, null, { name: "Reserva", target: 100_000, deadline: null, color: "beija-flor", investmentId });
    const { positions } = await listInvestments(p.ctx);
    expect((await listGoals(p.ctx))[0].plan.saved).toBe(positions[0].position.net);
    await expect(addGoalEntry(p.ctx, goalId, 1_000, "2026-12-20")).rejects.toThrow("acompanha um investimento");
  });
});

describe("categorias", () => {
  it("remover leva as transações para a categoria escolhida", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { categoryId: p.category("lazer") }));
    await removeCategory(p.ctx, p.category("lazer"), p.category("outros"));
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ categoryId: p.category("outros") }]);
    expect((await listCategories(p.ctx)).some((c) => c.slug === "lazer")).toBe(false);
  });

  it("não aceita dois nomes iguais, nem mudando maiúsculas", async () => {
    const p = await newPerson();
    await expect(saveCategory(p.ctx, null, { name: "mercado", kind: "expense", icon: "basket", color: "onca", budget: null })).rejects.toThrow("Já existe");
  });
});

describe("taxas do Banco Central", () => {
  it("consulta uma vez, guarda e reaproveita", async () => {
    const db = await testDb();
    const fetcher = vi.fn<RateFetcher>(async () => [{ date: "2026-12-01", value: 0.05 }, { date: "2026-12-02", value: 0.06 }]);
    const first = await loadRates(db, { cdi: "2026-12-01" }, "2026-12-20", fetcher);
    await loadRates(db, { cdi: "2026-12-05" }, "2026-12-20", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(first.updated).toBe(true);
    expect(first.rates.cdi!.get("2026-12-02")).toBe(0.06);
    // Pedir um período mais antigo exige buscar de novo.
    await loadRates(db, { cdi: "2025-01-01" }, "2026-12-20", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("sem internet, a tela continua funcionando, avisa e registra o motivo", async () => {
    const db = await testDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = vi.fn(offline);
    const ask = () => loadRates(db, { savings: "2026-12-01" }, "2026-12-20", down);
    expect((await ask()).updated).toBe(false);
    expect((await ask()).updated).toBe(false);
    // Uma vez só: durante o minuto de espera, o mesmo pedido nem tenta.
    expect(down).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Banco Central"), expect.any(Error));
    expect(await currentCdi(db, "2026-12-20", down)).toBeGreaterThan(5);
    log.mockRestore();
  });

  it("o pedido de uma pessoa que falha não para as taxas das outras", async () => {
    const db = await testDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher: RateFetcher = async (_, from) => {
      if (from < "2000-01-01") throw new Error("demorou demais");
      return [{ date: "2026-12-01", value: 0.05 }];
    };
    const [old, recent] = [{ selic: "1990-01-01" }, { selic: "2026-11-01" }];
    expect((await loadRates(db, old, "2026-12-20", fetcher)).updated).toBe(false);
    expect((await loadRates(db, recent, "2026-12-20", fetcher)).updated).toBe(true);
    // As duas séries juntas: uma espera, e a tela avisa, mas a outra foi buscada.
    const both = await loadRates(db, { ...old, ipca: "2026-11-01" }, "2026-12-20", fetcher);
    expect(both.updated).toBe(false);
    expect(both.rates.ipca!.size).toBe(1);
    log.mockRestore();
  });
});

describe("dados de exemplo", () => {
  it.each(["2026-12-25", "2027-01-01", "2027-02-28", "2027-03-05", "2027-03-31"])("em %s, todas as telas fecham com o mesmo número", async (today) => {
    const p = await newPerson(today);
    await loadSample(p.ctx);
    const month = today.slice(0, 7);
    const [entries, before, { whole: history, since }, saved, wallets] = await Promise.all([
      loadMonth(p.ctx, month), loadLedger(p.ctx, firstDay(shiftMonth(month, -3)), lastDay(shiftMonth(month, -1))), loadHistory(p.ctx, month), savedInMonth(p.ctx, month), listWallets(p.ctx),
    ]);
    const expense = tally(entries, "expense");
    expect(entries.length).toBeGreaterThan(5);
    for (const key of ["categoryId", "method", "walletId"] as const) {
      const parts = [...tallyBy(entries, "expense", (e) => e[key]).values()];
      expect(parts.reduce((s, x) => s + x.total, 0)).toBe(expense.total);
    }
    // O exemplo começa quatro meses antes, para as médias já saírem de três meses inteiros.
    expect(history).toEqual(before);
    const outlook = monthOutlook({ month, today, entries, history, since, limit: null, saved });
    expect(outlook.spent + outlook.upcoming).toBe(expense.total);
    expect(outlook.base).toBe(outlook.spent + outlook.upcoming + outlook.saved + outlook.free);

    // Ninguém quer ver um exemplo no vermelho ou com fatura esquecida.
    expect(wallets).toHaveLength(3);
    for (const w of wallets.filter((w) => !w.card)) expect(w.balance, w.name).toBeGreaterThan(0);
    const cardWallet = wallets.find((w) => w.card)!;
    const invoices = await listInvoices(p.ctx, { id: cardWallet.id, cycle: cardWallet.card! });
    expect(invoices.filter((i) => i.status === "overdue")).toEqual([]);
    expect(-cardWallet.balance).toBe(invoices.reduce((s, i) => s + i.total - i.paid, 0));
  });
});
