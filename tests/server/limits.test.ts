import { eq, getTableName, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { saveCategory } from "@/server/services/categories";
import { exportJson } from "@/server/services/export";
import { addGoalEntry, saveGoal } from "@/server/services/goals";
import { importRows } from "@/server/services/imports";
import { addInvestmentEntry, saveInvestment } from "@/server/services/investments";
import { registerDue } from "@/server/services/ledger";
import { describeRoom, ROOM } from "@/server/services/limits";
import { createRecurring, setRecurringPaused, updateRecurring, type RecurringInput } from "@/server/services/recurring";
import { restoreBackup } from "@/server/services/restore";
import {
  confirmOccurrence, createTransaction, deleteTransaction, restoreTransactions, saveTransfer, settleAll, skipOccurrence, updateTransaction,
} from "@/server/services/transactions";
import { saveWallet } from "@/server/services/wallets";
import { newPerson, testDb } from "./helpers";

type Person = Awaited<ReturnType<typeof newPerson>>;
type Kept = keyof typeof ROOM;

const count = async (p: Person, what: Kept) => (await testDb()).$count(ROOM[what].table, eq(ROOM[what].table.userId, p.ctx.userId));

/** Repete uma linha que a pessoa já tem até faltar só `free` para o limite. */
async function fill(p: Person, what: Kept, free = 0) {
  const { table, most } = ROOM[what];
  const name = sql.identifier(getTableName(table));
  const changes = what === "recurringSkip"
    ? sql`jsonb_build_object('occurrence_date', date '1800-01-01' + n)`
    : sql`jsonb_build_object('id', ${p.ctx.userId}::text || '-' || n, 'name', 'Cópia ' || n)`;
  await (await testDb()).execute(sql`
    insert into ${name} select copy.*
    from ${name} as model, generate_series(${(await count(p, what)) + 1}::int, ${most - free}::int) as n, jsonb_populate_record(model, ${changes}) as copy
    where model.ctid = (select ctid from ${name} where user_id = ${p.ctx.userId} limit 1)`);
}

const fixed = (p: Person, changes: Partial<RecurringInput> = {}): RecurringInput => ({
  kind: "expense", description: "Conta", amount: 100, walletId: p.checking, categoryId: null, method: "pix",
  frequency: "weekly", nextDate: "2026-12-21", endDate: null, autopay: false, investmentId: null, ...changes,
});
const stocks = (p: Person) => saveInvestment(p.ctx, null, { name: "Ações", institution: null, kind: "stock", indexer: "manual", rate: 0, maturity: null });
const trip = (p: Person) => saveGoal(p.ctx, null, { name: "Viagem", target: 100_000, deadline: null, color: "mico", investmentId: null });

/** Como a pessoa cria mais um de cada coisa. */
const ADD: Record<Kept, (p: Person) => Promise<(n: number) => Promise<unknown>>> = {
  wallet: async (p) => (n) =>
    saveWallet(p.ctx, null, { name: `Conta ${n}`, kind: "checking", color: "garoupa", balance: null, creditLimit: null, closingDay: null, dueDay: null }),
  category: async (p) => (n) => saveCategory(p.ctx, null, { name: `Categoria ${n}`, kind: "expense", icon: "bike", color: "mico", budget: null }),
  recurring: async (p) => () => createRecurring(p.ctx, fixed(p)),
  recurringSkip: async (p) => {
    const rule = await createRecurring(p.ctx, fixed(p));
    return (n) => skipOccurrence(p.ctx, rule, addDays("2026-12-21", 7 * n));
  },
  transaction: async (p) => () => createTransaction(p.ctx, p.entry(p.checking)),
  goal: async (p) => () => trip(p),
  goalEntry: async (p) => {
    const id = await trip(p);
    return () => addGoalEntry(p.ctx, id, 100, "2026-12-20");
  },
  investment: async (p) => () => stocks(p),
  investmentEntry: async (p) => {
    const id = await stocks(p);
    return () => addInvestmentEntry(p.ctx, id, { kind: "deposit", amount: 100, date: "2026-12-20", walletId: null });
  },
};

describe("quanto cabe em cada conta", () => {
  it.each(Object.keys(ADD) as Kept[])("%s: o último que cabe entra, e o seguinte é recusado com uma explicação", async (what) => {
    const p = await newPerson();
    const add = await ADD[what](p);
    await add(1);
    await fill(p, what, 1);
    await add(2);
    await expect(add(3)).rejects.toThrow(`O Garoupa guarda até ${describeRoom(what)} por pessoa`);
    expect(await count(p, what)).toBe(ROOM[what].most);
  });

  it("dois pedidos ao mesmo tempo não passam do limite", async () => {
    const p = await newPerson();
    const add = await ADD.wallet(p);
    await fill(p, "wallet", 1);
    const results = await Promise.allSettled([add(1), add(2), add(3)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await count(p, "wallet")).toBe(ROOM.wallet.most);
  });

  it("a conta cheia de uma pessoa não atrapalha a outra", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    await fill(ana, "wallet");
    await (await ADD.wallet(beto))(1);
    expect(await count(beto, "wallet")).toBe(3);
  });
});

describe("conta cheia de transações", () => {
  /** Com `free` vagas e um fixo que já venceu quatro vezes: 23 e 30/11, 7 e 14/12. */
  async function crowded(free: number, changes: Partial<RecurringInput> = {}) {
    const p = await newPerson("2026-12-20");
    const [first] = await createTransaction(p.ctx, p.entry(p.checking, { description: "Mercado" }));
    const rule = await createRecurring(p.at("2026-11-20"), fixed(p, { nextDate: "2026-11-23", ...changes }));
    await fill(p, "transaction", free);
    return { p, first, rule };
  }

  it("abrir o sistema lança o que cabe e não falha", async () => {
    const { p } = await crowded(3, { autopay: true });
    expect(await registerDue(p.ctx)).toBe(3);
    expect(await registerDue(p.ctx)).toBe(0);
    expect(await count(p, "transaction")).toBe(ROOM.transaction.most);
  });

  it("nenhum caminho passa do limite, e nada entra pela metade", async () => {
    const { p, rule } = await crowded(1);
    const removed = { ...(await p.ctx.db.query.transaction.findFirst({ where: (t) => eq(t.userId, p.ctx.userId) }))! };
    const row = { description: "Pix", amount: -500, date: "2026-12-10", categoryId: null, otherWalletId: null, fixed: null };
    const full = `O Garoupa guarda até ${describeRoom("transaction")} por pessoa`;
    await expect(createTransaction(p.ctx, p.entry(p.checking, { installments: 2 }))).rejects.toThrow(full);
    await expect(importRows(p.ctx, p.checking, [{ key: "a", ...row }, { key: "b", ...row }], null)).rejects.toThrow(full);
    await expect(settleAll(p.ctx)).rejects.toThrow(full);
    await expect(restoreTransactions(p.ctx, [{ ...removed, id: "a" }, { ...removed, id: "b" }])).rejects.toThrow(full);
    expect(await count(p, "transaction")).toBe(ROOM.transaction.most - 1);

    await confirmOccurrence(p.ctx, { recurringId: rule, date: "2026-12-14" });
    await expect(confirmOccurrence(p.ctx, { recurringId: rule, date: "2026-12-07" })).rejects.toThrow(full);
    await expect(saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 100, date: "2026-12-20", description: null, invoiceMonth: null })).rejects.toThrow(full);
    expect(await count(p, "transaction")).toBe(ROOM.transaction.most);
  });

  it("editar e apagar continuam funcionando, e apagar abre espaço", async () => {
    const { p, first } = await crowded(0);
    await updateTransaction(p.ctx, first, p.entry(p.checking, { description: "Feira" }));
    const removed = await deleteTransaction(p.ctx, first);
    expect(removed).toMatchObject([{ description: "Feira" }]);
    await restoreTransactions(p.ctx, removed);
    expect(await count(p, "transaction")).toBe(ROOM.transaction.most);
  });
});

describe("conta cheia de outras coisas", () => {
  it("o investimento fixo respeita o limite de movimentos, confirmado à mão, pelo extrato ou sozinho", async () => {
    const p = await newPerson("2026-12-20");
    const investmentId = await stocks(p);
    await addInvestmentEntry(p.ctx, investmentId, { kind: "deposit", amount: 100, date: "2026-12-01", walletId: null });
    const input = fixed(p, { kind: "investment", method: "transfer", investmentId, nextDate: "2026-11-23" });
    const rule = await createRecurring(p.at("2026-11-20"), input);
    await fill(p, "investmentEntry", 1);

    const full = `O Garoupa guarda até ${describeRoom("investmentEntry")} por pessoa`;
    const row = (date: string) => ({ key: date, description: "Aplicação", amount: -100, date, categoryId: null, otherWalletId: null, fixed: { recurringId: rule, date } });
    await expect(settleAll(p.ctx)).rejects.toThrow(full);
    await expect(importRows(p.ctx, p.checking, [row("2026-12-07"), row("2026-12-14")], null)).rejects.toThrow(full);
    await confirmOccurrence(p.ctx, { recurringId: rule, date: "2026-12-14" });
    await expect(confirmOccurrence(p.ctx, { recurringId: rule, date: "2026-12-07" })).rejects.toThrow(full);

    await updateRecurring(p.ctx, rule, { ...input, nextDate: "2026-12-21", autopay: true });
    expect(await registerDue(p.at("2026-12-29"))).toBe(0);
    expect(await count(p, "investmentEntry")).toBe(ROOM.investmentEntry.most);
  });

  it("voltar com um fixo pausado respeita o limite de datas puladas", async () => {
    const p = await newPerson("2026-12-20");
    const [other, resting] = [await createRecurring(p.ctx, fixed(p)), await createRecurring(p.ctx, fixed(p))];
    await skipOccurrence(p.ctx, other, "2026-12-21");
    await setRecurringPaused(p.ctx, resting, true);
    await fill(p, "recurringSkip", 1);
    await expect(setRecurringPaused(p.at("2027-01-10"), resting, false)).rejects.toThrow(`O Garoupa guarda até ${describeRoom("recurringSkip")} por pessoa`);
    await setRecurringPaused(p.at("2026-12-22"), resting, false);
    expect(await count(p, "recurringSkip")).toBe(ROOM.recurringSkip.most);
  });
});

it("uma cópia com mais do que cabe é recusada dizendo o que sobra, e a conta fica como estava", async () => {
  const source = await newPerson();
  await createRecurring(source.ctx, fixed(source));
  const copy = JSON.parse(JSON.stringify(await exportJson(source.ctx)));
  copy.fixos = Array.from({ length: ROOM.recurring.most + 1 }, (_, n) => ({ ...copy.fixos[0], id: `fixo-${n}` }));
  const p = await newPerson();
  await expect(restoreBackup(p.ctx, JSON.stringify(copy))).rejects.toThrow("Esta cópia tem mais do que cabe numa conta: até 200 fixos. Nada foi trazido.");
  copy.fixos.pop();
  await restoreBackup(p.ctx, JSON.stringify(copy));
  expect(await count(p, "recurring")).toBe(ROOM.recurring.most);
});
