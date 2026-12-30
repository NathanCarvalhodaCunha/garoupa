import { eq, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { listCategories, removeCategory, saveCategory, setBudget } from "@/server/services/categories";
import { addGoalEntry, deleteGoal, listGoals, saveGoal } from "@/server/services/goals";
import { addInvestmentEntry, deleteInvestment, deleteInvestmentEntry, investmentNames, listInvestmentMoves, listInvestments, saveInvestment } from "@/server/services/investments";
import { loadMonth } from "@/server/services/ledger";
import { getPreferences, resetData } from "@/server/services/preferences";
import { createRecurring, deleteRecurring, listRecurring, setRecurringPaused, updateRecurring, type RecurringInput } from "@/server/services/recurring";
import { loadSample } from "@/server/services/sample";
import {
  confirmOccurrence, createTransaction, saveTransfer, deleteTransaction, leftBehind, listPending, listTransfers, restoreTransactions, searchTransactions, setPaid, settleAll, unconfirmOccurrence, updateTransaction,
} from "@/server/services/transactions";
import { listWallets, removeWallet, saveWallet } from "@/server/services/wallets";
import { newPerson, testDb } from "./helpers";

const noRates = async () => [];
const card = { name: "X", kind: "checking", color: "onca", balance: 1, creditLimit: null, closingDay: null, dueDay: null } as const;

/** Todas as tabelas com dono: se nascer uma nova, ela entra no teste sozinha. */
const owned = (Object.values(schema) as unknown[]).filter((t): t is typeof schema.wallet => is(t, PgTable) && "userId" in t);
const countRows = async (userId: string) => {
  const db = await testDb();
  const counts: Record<string, number> = {};
  for (const table of owned) {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.userId, userId));
    counts[getTableName(table)] = row.n;
  }
  return counts;
};

describe("cada pessoa só enxerga e mexe no que é dela", () => {
  it("nenhuma operação alcança dados de outra pessoa", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    const [transactionId] = await createTransaction(ana.ctx, ana.entry(ana.checking, { description: "Segredo da Ana" }));
    const recurringId = await createRecurring(ana.ctx, {
      kind: "expense", description: "Fixo da Ana", amount: 100, walletId: ana.checking, categoryId: null, method: "pix", frequency: "monthly",
      nextDate: "2026-12-10", endDate: null, autopay: false, investmentId: null,
    });
    const investmentId = await saveInvestment(ana.ctx, null, { name: "CDB", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null });
    const saving: RecurringInput = {
      kind: "investment", description: "", amount: 100, walletId: ana.checking, categoryId: null, method: "transfer", frequency: "monthly",
      nextDate: "2026-12-10", endDate: null, autopay: false, investmentId,
    };
    const savingId = await createRecurring(ana.ctx, saving);
    const depositId = await confirmOccurrence(ana.ctx, { recurringId: savingId, date: "2026-12-10" });
    await addInvestmentEntry(ana.ctx, investmentId, { kind: "deposit", amount: 100, date: "2026-12-20", walletId: ana.checking }, { fetcher: noRates });
    await saveTransfer(ana.ctx, null, { fromWalletId: ana.checking, toWalletId: ana.cash, amount: 1, date: "2026-12-20", description: "Segredo da Ana", invoiceMonth: null });
    await createTransaction(ana.ctx, ana.entry(ana.checking, { date: "2026-11-10", paid: false }));
    const goalId = await saveGoal(ana.ctx, null, { name: "Meta", target: 1000, deadline: null, color: "mico", investmentId: null });
    const before = await countRows(ana.ctx.userId);
    const wallets = await listWallets(ana.ctx);

    expect(await loadMonth(beto.ctx, "2026-12")).toEqual([]);
    expect(await searchTransactions(beto.ctx, "segredo")).toEqual([]);
    expect(await searchTransactions(beto.ctx, "cdb")).toEqual([]);
    expect(await investmentNames(beto.ctx)).toEqual([]);
    expect(await listTransfers(beto.ctx, { text: "segredo" })).toEqual([]);
    expect([(await leftBehind(ana.ctx)).length, (await leftBehind(beto.ctx)).length]).toEqual([1, 0]);
    const moves = { walletId: ana.checking, from: "2026-12-01", to: "2026-12-31" };
    expect([(await listInvestmentMoves(ana.ctx, moves)).length, (await listInvestmentMoves(beto.ctx, moves)).length]).toEqual([1, 0]);
    const keys = (await listPending(ana.ctx, "2026-12-31")).map((e) => e.key);
    expect(keys).toHaveLength(2);
    expect(await settleAll(beto.ctx, keys)).toEqual({ paid: [], confirmed: [] });
    expect(await listRecurring(beto.ctx)).toEqual([]);
    expect(await listGoals(beto.ctx)).toEqual([]);
    expect((await listInvestments(beto.ctx, { fetcher: noRates })).positions).toEqual([]);

    const attempts: Array<() => Promise<unknown>> = [
      () => createTransaction(beto.ctx, beto.entry(ana.checking)),
      () => createTransaction(beto.ctx, beto.entry(beto.checking, { categoryId: ana.category("mercado") })),
      () => updateTransaction(beto.ctx, transactionId, beto.entry(beto.checking)),
      () => deleteTransaction(beto.ctx, transactionId),
      () => setPaid(beto.ctx, transactionId, false),
      () => saveTransfer(beto.ctx, null, { fromWalletId: beto.checking, toWalletId: ana.checking, amount: 1, date: "2026-12-20", description: null, invoiceMonth: null }),
      () => saveTransfer(beto.ctx, null, { fromWalletId: ana.checking, toWalletId: beto.checking, amount: 1, date: "2026-12-20", description: null, invoiceMonth: null }),
      () => confirmOccurrence(beto.ctx, { recurringId, date: "2026-12-10" }),
      () => setRecurringPaused(beto.ctx, recurringId, true),
      () => confirmOccurrence(beto.ctx, { recurringId: savingId, date: "2027-01-10" }),
      () => createRecurring(beto.ctx, { ...saving, walletId: beto.checking }),
      () => updateRecurring(beto.ctx, savingId, saving),
      () => saveWallet(beto.ctx, ana.checking, card),
      () => removeWallet(beto.ctx, ana.cash),
      () => removeCategory(beto.ctx, ana.category("mercado"), null),
      () => removeCategory(beto.ctx, beto.category("mercado"), ana.category("lazer")),
      () => saveCategory(beto.ctx, ana.category("mercado"), { name: "Invadida", kind: "expense", icon: "dots", color: "onca", budget: null }),
      () => saveGoal(beto.ctx, goalId, { name: "Invadida", target: 1, deadline: null, color: "onca", investmentId: null }),
      () => saveGoal(beto.ctx, null, { name: "Espiã", target: 1, deadline: null, color: "onca", investmentId }),
      () => addGoalEntry(beto.ctx, goalId, 100, "2026-12-20"),
      () => saveInvestment(beto.ctx, investmentId, { name: "Invadido", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null }),
      () => addInvestmentEntry(beto.ctx, investmentId, { kind: "deposit", amount: 1, date: "2026-12-20", walletId: null }, { fetcher: noRates }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow();
    // Estas não reclamam, só não encontram nada.
    await setBudget(beto.ctx, ana.category("mercado"), 1);
    await deleteRecurring(beto.ctx, recurringId);
    await deleteRecurring(beto.ctx, savingId);
    await unconfirmOccurrence(beto.ctx, depositId);
    await deleteInvestmentEntry(beto.ctx, depositId);
    await deleteGoal(beto.ctx, goalId);
    await deleteInvestment(beto.ctx, investmentId);

    expect(await countRows(ana.ctx.userId)).toEqual(before);
    expect(await listWallets(ana.ctx)).toEqual(wallets);
    expect((await listCategories(ana.ctx)).find((c) => c.slug === "mercado")).toMatchObject({ name: "Mercado", budget: null });
  });

  it("devolver uma transação adulterada não grava na conta de outra pessoa", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    const [id] = await createTransaction(beto.ctx, beto.entry(beto.checking));
    const [row] = await deleteTransaction(beto.ctx, id);
    await expect(restoreTransactions(beto.ctx, [{ ...row, userId: ana.ctx.userId, walletId: ana.checking }])).rejects.toThrow();
    await restoreTransactions(beto.ctx, [{ ...row, userId: ana.ctx.userId }]);
    expect(await loadMonth(ana.ctx, "2026-12")).toEqual([]);
    expect(await loadMonth(beto.ctx, "2026-12")).toHaveLength(1);
  });

  it("o próprio banco recusa uma linha que aponta para dados de outro dono", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    const db = await testDb();
    await expect(
      db.insert(schema.transaction).values({
        userId: beto.ctx.userId, walletId: ana.checking, kind: "expense", description: "x", amount: 1, date: "2026-12-20", method: "pix",
      }),
    ).rejects.toThrow();

    // O investimento fixo aponta para um investimento da própria pessoa, e só ele aponta.
    const investmentId = await saveInvestment(ana.ctx, null, { name: "CDB", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null });
    const rule = { description: "x", amount: 1, method: "transfer", frequency: "monthly", startDate: "2026-12-20" } as const;
    await expect(db.insert(schema.recurring).values({ ...rule, userId: beto.ctx.userId, walletId: beto.checking, kind: "investment", investmentId })).rejects.toThrow();
    await expect(db.insert(schema.recurring).values({ ...rule, userId: ana.ctx.userId, walletId: ana.checking, kind: "investment" })).rejects.toThrow();
    await expect(db.insert(schema.recurring).values({ ...rule, userId: ana.ctx.userId, walletId: ana.checking, kind: "expense", investmentId })).rejects.toThrow();
  });
});

describe("dados da conta", () => {
  it("excluir o usuário leva junto tudo o que é dele, e só dele", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    await loadSample(ana.ctx);
    await loadSample(beto.ctx);
    const others = await countRows(beto.ctx.userId);
    expect(Object.values(await countRows(ana.ctx.userId)).filter((n) => n > 0).length).toBeGreaterThan(8);
    const db = await testDb();
    await db.delete(schema.user).where(eq(schema.user.id, ana.ctx.userId));
    expect(Object.values(await countRows(ana.ctx.userId)).every((n) => n === 0)).toBe(true);
    expect(await countRows(beto.ctx.userId)).toEqual(others);
  });

  it("recomeçar do zero apaga os dados e deixa a conta pronta para usar", async () => {
    const p = await newPerson();
    await loadSample(p.ctx);
    expect(await getPreferences(p.ctx)).toMatchObject({ sample: true });
    await resetData(p.ctx);
    expect(await getPreferences(p.ctx)).toMatchObject({ sample: false, monthlyLimit: null });
    expect(await countRows(p.ctx.userId)).toMatchObject({ transaction: 0, recurring: 0, goal: 0, investment: 0, wallet: 2 });
  });

  it("duas abas abertas no primeiro acesso não duplicam contas nem categorias", async () => {
    const db = await testDb();
    await db.insert(schema.user).values({ id: "duas-abas", name: "Duas Abas", email: "duas@exemplo.com" });
    const ctx = { db, userId: "duas-abas", today: "2026-12-20" };
    await Promise.all([getPreferences(ctx), getPreferences(ctx), getPreferences(ctx)]);
    expect(await listWallets(ctx)).toHaveLength(2);
  });
});
