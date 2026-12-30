import { describe, expect, it } from "vitest";
import { addGoalEntry, listGoals, saveGoal } from "@/server/services/goals";
import { importRows, type ImportRow } from "@/server/services/imports";
import { addInvestmentEntry, listInvestments, saveInvestment } from "@/server/services/investments";
import { createRecurring } from "@/server/services/recurring";
import { saveCategory } from "@/server/services/categories";
import { confirmOccurrence, createTransaction, listPending, settleAll } from "@/server/services/transactions";
import { newPerson } from "./helpers";

const outcomes = async (...tasks: Array<Promise<unknown>>) => (await Promise.allSettled(tasks)).map((r) => r.status).sort();
const ONE_WINS = ["fulfilled", "rejected"];

describe("dois aparelhos ao mesmo tempo", () => {
  it("não retiram da meta mais do que ela tem", async () => {
    const p = await newPerson();
    const id = await saveGoal(p.ctx, null, { name: "Viagem", target: 100_000, deadline: null, color: "mico", investmentId: null });
    await addGoalEntry(p.ctx, id, 10_000, "2026-12-20");
    expect(await outcomes(addGoalEntry(p.ctx, id, -8_000, "2026-12-20"), addGoalEntry(p.ctx, id, -8_000, "2026-12-20"))).toEqual(ONE_WINS);
    expect((await listGoals(p.ctx))[0].plan.saved).toBe(2_000);
  });

  it("não resgatam o mesmo dinheiro duas vezes", async () => {
    const p = await newPerson();
    const id = await saveInvestment(p.ctx, null, { name: "Ações", institution: null, kind: "stock", indexer: "manual", rate: 0, maturity: null });
    await addInvestmentEntry(p.ctx, id, { kind: "deposit", amount: 50_000, date: "2026-12-01", walletId: null });
    const withdraw = () => addInvestmentEntry(p.ctx, id, { kind: "withdrawal", amount: 40_000, date: "2026-12-20", walletId: p.checking });
    expect(await outcomes(withdraw(), withdraw())).toEqual(ONE_WINS);
    expect((await listInvestments(p.ctx)).positions[0].position.gross).toBe(10_000);
    expect(await p.balance(p.checking)).toBe(40_000);
  });

  it("não pagam a mesma conta duas vezes", async () => {
    const p = await newPerson();
    const rule = { kind: "expense" as const, amount: 9_900, walletId: p.checking, categoryId: null, method: "pix" as const, frequency: "monthly" as const, endDate: null, autopay: false, investmentId: null };
    const id = await createRecurring({ ...p.ctx, today: "2026-12-01" }, { ...rule, description: "Internet", nextDate: "2026-12-10" });
    expect(await outcomes(confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-10" }), confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-10" }))).toEqual(ONE_WINS);
    expect(await p.balance(p.checking)).toBe(-9_900);

    const investmentId = await saveInvestment(p.ctx, null, { name: "CDB", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null });
    const saving = await createRecurring({ ...p.ctx, today: "2026-12-01" }, { ...rule, kind: "investment", description: "", amount: 100, nextDate: "2026-12-11", investmentId });
    const apply = () => confirmOccurrence(p.ctx, { recurringId: saving, date: "2026-12-11" });
    expect(await outcomes(apply(), apply())).toEqual(ONE_WINS);
    expect(await p.balance(p.checking)).toBe(-10_000);

    await createRecurring({ ...p.ctx, today: "2026-12-01" }, { ...rule, description: "Luz", nextDate: "2026-12-12" });
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 5_000, date: "2026-12-15", paid: false }));
    await Promise.all([settleAll(p.ctx), settleAll(p.ctx)]);
    expect(await listPending(p.ctx, p.ctx.today)).toEqual([]);
    expect(await p.balance(p.checking)).toBe(-24_900);
  });

  it("não importam o mesmo extrato duas vezes", async () => {
    const p = await newPerson();
    const row: ImportRow = { key: "ofx:1", description: "Mercado", amount: -8_250, date: "2026-12-10", categoryId: null, otherWalletId: null, fixed: null };
    const results = await Promise.all([importRows(p.ctx, p.checking, [row], null), importRows(p.ctx, p.checking, [row], null)]);
    expect(results.map((r) => r.ids.length).sort()).toEqual([0, 1]);
    expect(await p.balance(p.checking)).toBe(-8_250);
  });

  it("não criam duas categorias com o mesmo nome, e quem perde recebe uma explicação", async () => {
    const p = await newPerson();
    const create = () => saveCategory(p.ctx, null, { name: "Bicicleta", kind: "expense", icon: "bike", color: "mico", budget: null });
    const results = await Promise.allSettled([create(), create()]);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(1);
    expect(String(failed[0].reason.message)).toMatch(/já (existe|tem)/i);
  });
});
