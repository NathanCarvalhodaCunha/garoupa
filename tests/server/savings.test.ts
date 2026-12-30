import { describe, expect, it, vi } from "vitest";
import { monthOutlook } from "@/domain/outlook";
import { tally, tallyBy } from "@/domain/ledger";
import { listCategories, removeCategory, saveCategory } from "@/server/services/categories";
import { addGoalEntry, listGoals, saveGoal } from "@/server/services/goals";
import { addInvestmentEntry, listInvestments, saveInvestment } from "@/server/services/investments";
import { loadHistory, loadMonth, savedInMonth } from "@/server/services/ledger";
import { currentCdi, loadRates, type RateFetcher } from "@/server/services/rates";
import { loadSample } from "@/server/services/sample";
import { createTransaction } from "@/server/services/transactions";
import { listInvoices, listWallets } from "@/server/services/wallets";
import { newPerson, testDb } from "./helpers";

const offline: RateFetcher = async () => {
  throw new Error("sem internet");
};

describe("investimentos", () => {
  it("aporte sai da conta, conta como guardado e não vira gasto", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 100_000 }));
    const id = await saveInvestment(p.ctx, null, { name: "Ações", institution: null, kind: "stock", indexer: "manual", rate: 0, maturity: null });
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
    const result = await loadRates(db, { savings: "2026-12-01" }, "2026-12-20", offline);
    expect(result.updated).toBe(false);
    expect(await currentCdi(db, "2026-12-20", offline)).toBeGreaterThan(5);
    // Uma vez só: durante o minuto de espera, a segunda consulta nem tenta.
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Banco Central"), expect.any(Error));
    log.mockRestore();
  });
});

describe("dados de exemplo", () => {
  it.each(["2026-12-25", "2027-01-01", "2027-02-28", "2027-03-05", "2027-03-31"])("em %s, todas as telas fecham com o mesmo número", async (today) => {
    const p = await newPerson(today);
    await loadSample(p.ctx);
    const month = today.slice(0, 7);
    const [entries, { entries: before, whole: history, since }, saved, wallets] = await Promise.all([
      loadMonth(p.ctx, month), loadHistory(p.ctx, month), savedInMonth(p.ctx, month), listWallets(p.ctx),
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
