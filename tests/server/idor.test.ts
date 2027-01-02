import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Result } from "@/server/actions/run";
import type { Ctx } from "@/server/context";
import { transaction } from "@/server/db/schema";
import { netWorthHistory } from "@/server/services/analysis";
import { listCategories } from "@/server/services/categories";
import { exportCsv, exportJson } from "@/server/services/export";
import { listGoals } from "@/server/services/goals";
import { investmentNames, listInvestmentMoves, listInvestments } from "@/server/services/investments";
import { loadHistory, loadLedger, priceChanges, savedInMonth, trackingSince } from "@/server/services/ledger";
import { getPreferences, isUntouched, missingSteps } from "@/server/services/preferences";
import { comingDeposits, expenseFrequencies, listRecurring, recurringCalendar, type RecurringInput } from "@/server/services/recurring";
import {
  categoryHistory, leftBehind, listInstallmentPlans, listPending, listTransfers, searchTransactions, type TransactionInput, type TransactionSnapshot,
} from "@/server/services/transactions";
import { listInvoices, listWallets } from "@/server/services/wallets";
import { newPerson, rowsOf, testDb } from "./helpers";

/**
 * IDOR é trocar um identificador no pedido para alcançar o que é de outra pessoa.
 *
 * Aqui Beto entra na conta dele e chama cada ação do site com os identificadores de Ana. Para ele,
 * o que é dela tem de se comportar igual ao que não existe.
 */
let signedIn: Ctx;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/session", () => ({ getCtx: async () => signedIn }));
const finance = await import("@/server/actions/finance");
const account = await import("@/server/actions/account");
// Parte dos ataques só para nas chaves do banco, e a ação registra a falha.
beforeAll(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

/* ── Pedidos certos, para o identificador ser o único problema de cada ataque ── */
const TODAY = "2026-12-20";
const look = { name: "Nova", color: "onca" } as const;
const walletInput = { ...look, kind: "savings", balance: 999, creditLimit: null, closingDay: null, dueDay: null } as const;
const categoryInput = { ...look, kind: "expense", icon: "dots", budget: null } as const;
const investmentInput = { name: "Novo", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null } as const;
const goalInput = (investmentId: string | null = null) => ({ ...look, target: 999, deadline: null, investmentId });
const expense = (walletId: string, changes: Partial<TransactionInput> = {}): TransactionInput => ({
  kind: "expense", description: "Nova", amount: 999, date: TODAY, walletId, categoryId: null, method: "pix", paid: true, installments: 1, invoiceMonth: null, notes: null, ...changes,
});
const transferInput = (fromWalletId: string, toWalletId: string) => ({ fromWalletId, toWalletId, amount: 999, date: TODAY, description: null, invoiceMonth: null });
const bill = (walletId: string, changes: Partial<RecurringInput> = {}): RecurringInput => ({
  kind: "expense", description: "Nova", amount: 999, walletId, categoryId: null, method: "pix", frequency: "monthly", nextDate: "2027-02-10", endDate: null, autopay: false, investmentId: null, ...changes,
});
const saving = (walletId: string, investmentId: string, changes: Partial<RecurringInput> = {}) => bill(walletId, { kind: "investment", method: "transfer", investmentId, ...changes });
const occurrence = (recurringId: string, date: string, amount: number | null = null) => ({ recurringId, date, amount, paidOn: null });
const investmentEntry = (kind: "deposit" | "withdrawal", walletId: string, amount = 1) => ({ kind, amount, date: TODAY, walletId });
const line = (changes: { categoryId?: string; otherWalletId?: string; fixed?: { recurringId: string; date: string } } = {}) => ({
  key: crypto.randomUUID(), date: TODAY, description: "Linha do extrato", amount: -999, categoryId: null, otherWalletId: null, fixed: null, ...changes,
});
const removed = (me: Belongings, changes: Partial<TransactionSnapshot> = {}): TransactionSnapshot => ({
  id: crypto.randomUUID(), userId: me.user, kind: "expense", description: "Voltou", amount: 999, date: TODAY, walletId: me.wallet, toWalletId: null, categoryId: null, method: "pix", paid: true,
  invoiceMonth: null, installmentGroup: null, installmentNumber: null, installmentCount: null, recurringId: null, occurrenceDate: null, notes: null, importKey: null, createdAt: new Date(), ...changes,
});

/* ── Uma pessoa com uma coisa de cada tipo, e o identificador de cada uma ── */
type Person = Awaited<ReturnType<typeof busyPerson>>;
type Belongings = Person["has"];

async function done<T>(reply: Promise<Result<T>>): Promise<T> {
  const result = await reply;
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

async function busyPerson() {
  const { ctx, checking, cash, category, card: newCard } = await newPerson(TODAY);
  signedIn = ctx;
  const card = await newCard();
  const archived = await done(finance.saveWallet({ id: null, input: { ...walletInput, name: "Antiga" } }));
  await done(finance.saveTransaction({ id: null, input: expense(archived) }));
  await done(finance.removeWallet({ id: archived }));

  const [paid] = await done(finance.saveTransaction({ id: null, input: expense(checking, { amount: 5_000, categoryId: category("mercado") }) }));
  const [pending] = await done(finance.saveTransaction({ id: null, input: expense(checking, { paid: false }) }));
  await done(finance.saveTransaction({ id: null, input: expense(checking, { date: "2026-11-20", paid: false }) }));
  const [installment] = await done(finance.saveTransaction({ id: null, input: expense(card, { installments: 3 }) }));
  const transfer = await done(finance.saveTransfer({ id: null, input: { ...transferInput(checking, cash), amount: 10 } }));

  const investment = await done(finance.saveInvestment({ id: null, input: { ...investmentInput, name: "CDB" } }));
  const deposit = await done(finance.addInvestmentEntry({ id: investment, entry: investmentEntry("deposit", checking, 5_000) }));
  const goal = await done(finance.saveGoal({ id: null, input: { ...goalInput(), name: "Viagem" } }));
  const saved = await done(finance.addGoalEntry({ id: goal, amount: 50, date: TODAY }));

  const rule = await done(finance.saveRecurring({ id: null, input: bill(checking, { amount: 10, nextDate: "2026-09-10" }) }));
  for (const date of ["2026-09-10", "2026-10-10", "2026-11-10"]) await done(finance.confirmOccurrence(occurrence(rule, date)));
  const confirmed = await done(finance.confirmOccurrence(occurrence(rule, "2026-12-10", 20)));
  await done(finance.skipOccurrence({ recurringId: rule, date: "2027-01-10" }));
  await done(finance.saveRecurring({ id: null, input: bill(checking, { nextDate: "2026-12-15" }) }));
  const savingRule = await done(finance.saveRecurring({ id: null, input: saving(checking, investment, { amount: 10, nextDate: "2026-12-10" }) }));
  const applied = await done(finance.confirmOccurrence(occurrence(savingRule, "2026-12-10")));

  const { ids: [imported] } = await done(finance.importRows({ walletId: checking, invoiceMonth: null, rows: [line()] }));
  await done(account.savePreferences({ monthlyLimit: 5_000 }));
  return {
    ctx,
    has: {
      user: ctx.userId, wallet: checking, cash, card, archived, category: category("mercado"), otherCategory: category("lazer"), paid, pending, installment, transfer, investment, deposit, applied, goal, saved,
      rule, confirmed, savingRule, imported, waiting: (await listPending(ctx, TODAY)).map((entry) => entry.key),
    },
  };
}

/** Identificadores que não são de ninguém. */
const nobodys = new Proxy({} as Belongings, { get: (_, what) => (what === "waiting" ? [crypto.randomUUID()] : crypto.randomUUID()) });

/** Escreve um dono em cada pedaço do pedido, para quem tentar gravar na conta de outra pessoa. */
function claiming(owner: string, request: unknown): unknown {
  if (Array.isArray(request)) return request.map((part) => claiming(owner, part));
  if (request === null || typeof request !== "object" || request instanceof Date) return request;
  return { ...Object.fromEntries(Object.entries(request).map(([key, value]) => [key, claiming(owner, value)])), userId: owner };
}

/* ── Os ataques: `me` é o que é de Beto, `x` é o identificador trocado ── */
const attacks: { [Name in keyof typeof finance]: (me: Belongings, x: Belongings) => Array<Parameters<(typeof finance)[Name]>[0]> } = {
  saveTransaction: (me, x) => [
    { id: x.paid, input: expense(me.wallet) },
    { id: null, input: expense(x.wallet) },
    { id: null, input: expense(me.wallet, { categoryId: x.category }) },
    { id: me.paid, input: expense(x.cash) },
    { id: me.paid, input: expense(me.wallet, { categoryId: x.otherCategory }) },
  ],
  deleteTransaction: (_, x) => [{ id: x.paid, scope: "one" }, { id: x.installment, scope: "following" }, { id: x.installment, scope: "all" }],
  restoreTransactions: (me, x) => [
    [removed(me, { id: x.paid })],
    [removed(me, { userId: x.user })],
    [removed(me, { walletId: x.wallet })],
    [removed(me, { kind: "transfer", method: "transfer", toWalletId: x.cash })],
    [removed(me, { categoryId: x.category })],
    [removed(me, { recurringId: x.rule, occurrenceDate: "2027-02-10" })],
  ],
  setPaid: (_, x) => [{ id: x.pending, paid: true }, { id: x.paid, paid: false }],
  saveTransfer: (me, x) => [
    { id: x.transfer, input: transferInput(me.wallet, me.cash) },
    { id: null, input: transferInput(x.wallet, me.cash) },
    { id: null, input: transferInput(me.wallet, x.cash) },
    { id: me.transfer, input: transferInput(me.wallet, x.cash) },
  ],
  settleAll: (_, x) => [{ keys: x.waiting }],
  unsettle: (_, x) => [{ paid: [x.paid], confirmed: [] }, { paid: [], confirmed: [x.confirmed] }, { paid: [], confirmed: [x.applied] }],
  saveRecurring: (me, x) => [
    { id: x.rule, input: bill(me.wallet) },
    { id: x.savingRule, input: saving(me.wallet, me.investment) },
    { id: null, input: bill(x.wallet) },
    { id: null, input: bill(me.wallet, { categoryId: x.category }) },
    { id: null, input: saving(me.wallet, x.investment) },
    { id: me.rule, input: bill(x.cash) },
    { id: me.rule, input: bill(me.wallet, { categoryId: x.category }) },
    { id: me.savingRule, input: saving(me.wallet, x.investment) },
  ],
  pauseRecurring: (_, x) => [{ id: x.rule, paused: true }],
  deleteRecurring: (_, x) => [{ id: x.rule }, { id: x.savingRule }],
  confirmOccurrence: (_, x) => [occurrence(x.rule, "2027-02-10"), occurrence(x.savingRule, "2027-02-10")],
  unconfirmOccurrence: (_, x) => [{ id: x.confirmed }, { id: x.applied }],
  skipOccurrence: (_, x) => [{ recurringId: x.rule, date: "2027-02-10" }],
  unskipOccurrence: (_, x) => [{ recurringId: x.rule, date: "2027-01-10" }],
  saveWallet: (_, x) => [{ id: x.wallet, input: walletInput }],
  removeWallet: (_, x) => [{ id: x.cash }],
  restoreWallet: (_, x) => [{ id: x.archived }],
  saveCategory: (_, x) => [{ id: x.category, input: categoryInput }],
  removeCategory: (me, x) => [{ id: x.category, moveTo: null }, { id: me.category, moveTo: x.otherCategory }],
  setBudget: (_, x) => [{ id: x.category, budget: 1 }],
  saveGoal: (me, x) => [{ id: x.goal, input: goalInput() }, { id: null, input: goalInput(x.investment) }, { id: me.goal, input: goalInput(x.investment) }],
  deleteGoal: (_, x) => [{ id: x.goal }],
  addGoalEntry: (_, x) => [{ id: x.goal, amount: 1, date: TODAY }, { id: x.goal, amount: -1, date: TODAY }],
  deleteGoalEntry: (_, x) => [{ id: x.saved }],
  saveInvestment: (_, x) => [{ id: x.investment, input: investmentInput }],
  deleteInvestment: (_, x) => [{ id: x.investment }],
  addInvestmentEntry: (me, x) => [
    { id: x.investment, entry: investmentEntry("deposit", me.wallet) },
    { id: x.investment, entry: investmentEntry("withdrawal", me.wallet) },
    { id: me.investment, entry: investmentEntry("deposit", x.wallet) },
  ],
  deleteInvestmentEntry: (_, x) => [{ id: x.deposit }, { id: x.applied }],
  previewImport: (_, x) => [{ walletId: x.wallet, rows: [line()] }],
  importRows: (me, x) => [
    { walletId: x.wallet, invoiceMonth: null, rows: [line()] },
    { walletId: me.wallet, invoiceMonth: null, rows: [line({ categoryId: x.category })] },
    { walletId: me.wallet, invoiceMonth: null, rows: [line({ otherWalletId: x.cash })] },
    { walletId: me.wallet, invoiceMonth: null, rows: [line({ fixed: { recurringId: x.rule, date: "2027-02-10" } })] },
  ],
  undoImport: (_, x) => [{ ids: [x.imported] }],
};

describe("com o identificador de outra pessoa, a ação responde como se ele não existisse", () => {
  /** Faz o pedido e anota o que a pessoa recebeu e o que mudou na conta dela. */
  async function attempt(ctx: Ctx, name: keyof typeof finance, input: unknown) {
    const before = await rowsOf(ctx.userId);
    signedIn = ctx;
    const reply = await (finance[name] as (input: unknown) => Promise<Result<unknown>>)(input);
    const after = await rowsOf(ctx.userId);
    return {
      reply: JSON.stringify(reply).replace(/[\da-f-]{32,36}/g, "…"),
      changed: JSON.stringify(after) !== JSON.stringify(before),
      gained: Object.keys(after).map((table) => after[table].length - before[table].length),
    };
  }

  let ana: Person;
  beforeAll(async () => void (ana = await busyPerson()));

  it.each(Object.keys(finance) as Array<keyof typeof finance>)("%s", async (name) => {
    expect(attacks, "esta ação é nova: escreva os ataques dela em `attacks`").toHaveProperty(name);
    const untouched = await rowsOf(ana.ctx.userId);
    for (let i = 0; i < attacks[name](ana.has, ana.has).length; i++) {
      const beto = await busyPerson();
      const request = (x: Belongings) => attacks[name](beto.has, x)[i];
      const expected = await attempt(beto.ctx, name, request(nobodys));
      expect(await attempt(beto.ctx, name, request(ana.has)), `ataque ${i + 1}`).toEqual(expected);
      // Só com o que é dele, o mesmo pedido funciona: sem isto, um ataque mal escrito passaria sempre.
      // E vale na conta dele, mesmo com Ana escrita como dona.
      const own = await attempt(beto.ctx, name, claiming(ana.has.user, request(beto.has)));
      expect(own, `pedido ${i + 1} com o que é dele`).toMatchObject({ reply: expect.stringContaining('"ok":true'), changed: name !== "previewImport" });
      expect(await rowsOf(ana.ctx.userId), `ataque ${i + 1}`).toEqual(untouched);
    }
  });
});

it("dizer que uma parcela é da compra de outra pessoa não alcança a compra dela", async () => {
  const [ana, beto] = [await busyPerson(), await busyPerson()];
  const db = await testDb();
  const before = await rowsOf(ana.ctx.userId);
  const [{ installmentGroup }] = await db.select().from(transaction).where(eq(transaction.id, ana.has.installment));
  signedIn = beto.ctx;
  await done(finance.restoreTransactions([removed(beto.has, { installmentGroup, installmentNumber: 1, installmentCount: 3 })]));
  const [{ id }] = await db.select().from(transaction).where(and(eq(transaction.userId, beto.ctx.userId), eq(transaction.installmentGroup, installmentGroup!)));
  // As duas coisas que agem na compra inteira: renomear e excluir todas as parcelas.
  await done(finance.saveTransaction({ id, input: expense(beto.has.wallet, { description: "Invadida" }) }));
  expect(await done(finance.deleteTransaction({ id, scope: "all" }))).toHaveLength(1);
  expect(await rowsOf(ana.ctx.userId)).toEqual(before);
});

it("as ações da conta ignoram um dono escrito no pedido", async () => {
  const [ana, beto] = [await busyPerson(), await newPerson(TODAY)];
  const before = await rowsOf(ana.ctx.userId);
  const requests: { [Name in keyof typeof account]: Parameters<(typeof account)[Name]>[0] } = {
    savePreferences: { monthlyLimit: 1 }, startSample: {}, startOver: {}, beginTutorial: {}, endTutorial: { clear: true }, bringCopy: { text: JSON.stringify(await exportJson(ana.ctx)) },
  };
  signedIn = beto.ctx;
  for (const name of Object.keys(account) as Array<keyof typeof account>) {
    // O exemplo e a cópia só entram numa conta vazia.
    await done(account.startOver({}));
    const reply = await (account[name] as (input: unknown) => Promise<Result<unknown>>)(claiming(ana.has.user, requests[name]));
    expect(reply, name).toMatchObject({ ok: true });
    expect(await rowsOf(ana.ctx.userId), name).toEqual(before);
  }
});

it("nada do que uma pessoa lê muda quando outra enche a conta", async () => {
  /** Tudo o que as telas e os arquivos leem, com os identificadores que cabem num endereço. */
  const read = async (ctx: Ctx, x: Belongings) => {
    const [from, to] = ["2026-11-01", "2026-12-31"];
    return {
      wallets: await listWallets(ctx, { archived: true }), invoices: await listInvoices(ctx, { id: x.card, cycle: { closingDay: 27, dueDay: 5 } }), categories: await listCategories(ctx, { archived: true }),
      ledger: await loadLedger(ctx, from, to), history: await loadHistory(ctx, "2026-12"), since: await trackingSince(ctx), saved: await savedInMonth(ctx, "2026-12"), prices: await priceChanges(ctx, "2026-12"),
      pending: await listPending(ctx, to), behind: await leftBehind(ctx), search: await searchTransactions(ctx, "nova"), learned: await categoryHistory(ctx), plans: await listInstallmentPlans(ctx),
      transfers: await listTransfers(ctx), walletTransfers: await listTransfers(ctx, { walletId: x.wallet, from, to }), rules: await listRecurring(ctx), calendar: await recurringCalendar(ctx, from, to),
      coming: await comingDeposits(ctx), frequencies: await expenseFrequencies(ctx, "2026-12"), goals: await listGoals(ctx), investments: (await listInvestments(ctx)).positions, names: await investmentNames(ctx),
      moves: await listInvestmentMoves(ctx, { walletId: x.wallet, from, to }), worth: await netWorthHistory(ctx, ["2026-11", "2026-12"]), preferences: await getPreferences(ctx), steps: await missingSteps(ctx),
      untouched: await isUntouched(ctx), csv: await exportCsv(ctx), copy: await exportJson(ctx),
    };
  };
  const beto = await newPerson(TODAY);
  const before = await read(beto.ctx, nobodys);
  const ana = await busyPerson();
  expect(await read(beto.ctx, ana.has)).toEqual(before);
  // E Ana vê o que é dela em cada uma dessas leituras: nenhuma ficou vazia por engano.
  const hers = await read(ana.ctx, ana.has);
  for (const what of Object.keys(before) as Array<keyof typeof before>) expect(hers[what], what).not.toEqual(before[what]);
});
