import { describe, expect, it } from "vitest";
import { saveGoal } from "@/server/services/goals";
import { getPreferences, isUntouched, resetData } from "@/server/services/preferences";
import { loadSample } from "@/server/services/sample";
import { createTransaction, searchTransactions } from "@/server/services/transactions";
import { listWallets, saveWallet } from "@/server/services/wallets";
import { newPerson } from "./helpers";

describe("dados de exemplo", () => {
  it("nunca passam por cima do que a pessoa já anotou", async () => {
    const withEntry = await newPerson();
    await createTransaction(withEntry.ctx, withEntry.entry(withEntry.checking, { description: "Minha compra" }));
    await expect(loadSample(withEntry.ctx)).rejects.toThrow(/conta vazia/);
    expect(await searchTransactions(withEntry.ctx, "minha compra")).toHaveLength(1);

    const withBalance = await newPerson();
    const [wallet] = await listWallets(withBalance.ctx);
    await saveWallet(withBalance.ctx, wallet.id, { name: wallet.name, kind: wallet.kind, color: wallet.color, balance: 90_000, creditLimit: null, closingDay: null, dueDay: null });
    await expect(loadSample(withBalance.ctx)).rejects.toThrow();
    expect(await withBalance.balance(wallet.id)).toBe(90_000);

    const withGoal = await newPerson();
    await saveGoal(withGoal.ctx, null, { name: "Viagem", target: 100_000, deadline: null, color: "arara", investmentId: null });
    expect(await isUntouched(withGoal.ctx)).toBe(false);
  });

  it("dois cliques ao mesmo tempo carregam uma vez só", async () => {
    const p = await newPerson();
    const results = await Promise.allSettled([loadSample(p.ctx), loadSample(p.ctx)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await listWallets(p.ctx)).filter((w) => w.card)).toHaveLength(1);
    expect((await getPreferences(p.ctx)).sample).toBe(true);
  });

  it("depois de recomeçar, a conta volta a estar vazia", async () => {
    const p = await newPerson();
    await loadSample(p.ctx);
    expect(await isUntouched(p.ctx)).toBe(false);
    await resetData(p.ctx);
    expect(await isUntouched(p.ctx)).toBe(true);
  });
});
