import { describe, expect, it } from "vitest";
import {
  createTransaction, saveTransfer, deleteTransaction, listInstallmentPlans, restoreTransactions, setPaid, updateTransaction,
} from "@/server/services/transactions";
import { loadMonth } from "@/server/services/ledger";
import { listInvoices, listWallets, removeWallet, saveWallet } from "@/server/services/wallets";
import { newPerson } from "./helpers";

const cycle = { closingDay: 27, dueDay: 5 };

describe("saldo das contas", () => {
  it("soma o que foi pago e recebido e ignora o que está pendente ou no futuro", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 300_000 }));
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 45_050 }));
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 9_999, paid: false }));
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 7_777, date: "2026-12-28" }));
    expect(await p.balance(p.checking)).toBe(300_000 - 45_050);
    expect(await p.balance(p.cash)).toBe(0);
  });

  it("transferência muda as contas, não o patrimônio nem os gastos", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 100_000 }));
    await saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 30_000, date: "2026-12-20", description: null, invoiceMonth: null });
    expect(await p.balance(p.checking)).toBe(70_000);
    expect(await p.balance(p.cash)).toBe(30_000);
    expect((await loadMonth(p.ctx, "2026-12")).filter((e) => e.kind === "expense")).toEqual([]);
  });

  it("desfazer um pagamento adiantado devolve o vencimento", async () => {
    const p = await newPerson();
    const [id] = await createTransaction(p.ctx, p.entry(p.checking, { date: "2026-12-28", paid: false }));
    await setPaid(p.ctx, id, true);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ date: "2026-12-20", status: "done" }]);
    await setPaid(p.ctx, id, false, "2026-12-28");
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ date: "2026-12-28", status: "pending" }]);
  });

  it("a parcela leva junto a observação, para ela não se perder ao editar", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 20_000, installments: 2, notes: "Garantia até 2028" }));
    expect((await listInstallmentPlans(p.ctx))[0].items.map((i) => i.notes)).toEqual(["Garantia até 2028", "Garantia até 2028"]);
  });

  it("ajustar o saldo não cria gasto falso", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { amount: 5_000 }));
    await saveWallet(p.ctx, p.checking, { name: "Conta principal", kind: "checking", color: "garoupa", balance: 123_456, creditLimit: null, closingDay: null, dueDay: null });
    expect(await p.balance(p.checking)).toBe(123_456);
    expect(await loadMonth(p.ctx, "2026-12")).toHaveLength(1);
  });

  it("conta com histórico é arquivada; sem uso, apagada", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking));
    expect(await removeWallet(p.ctx, p.checking)).toBe("archived");
    expect(await removeWallet(p.ctx, p.cash)).toBe("deleted");
    expect(await listWallets(p.ctx)).toEqual([]);
    expect(await loadMonth(p.ctx, "2026-12")).toHaveLength(1);
  });
});

describe("cartão de crédito", () => {
  it("parcelar em 3 vezes cria a dívida inteira hoje e reparte as faturas", async () => {
    const p = await newPerson();
    const card = await p.card();
    await createTransaction(p.ctx, p.entry(card, { amount: 10_000, installments: 3, date: "2026-12-10" }));
    expect(await p.balance(card)).toBe(-10_000);

    const invoices = await listInvoices(p.ctx, { id: card, cycle });
    expect(invoices.map((i) => [i.period.month, i.total, i.status])).toEqual([
      ["2027-01", 3_334, "open"],
      ["2027-02", 3_333, "future"],
      ["2027-03", 3_333, "future"],
    ]);
    const [plan] = await listInstallmentPlans(p.ctx);
    expect(plan).toMatchObject({ total: 10_000, paid: 3_334, left: 6_666, count: 3, paidCount: 1 });
  });

  it("pagar a fatura abate a dívida e não conta como gasto de novo", async () => {
    const p = await newPerson("2026-12-29");
    const card = await p.card();
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", amount: 50_000, date: "2026-12-05" }));
    await createTransaction(p.ctx, p.entry(card, { amount: 20_000, date: "2026-12-10" }));
    // Sem dizer o mês, o pagamento vai para a fatura mais antiga em aberto.
    await saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: card, amount: 20_000, date: "2026-12-29", description: null, invoiceMonth: null });

    expect(await p.balance(card)).toBe(0);
    expect(await p.balance(p.checking)).toBe(30_000);
    const january = (await listInvoices(p.ctx, { id: card, cycle })).find((i) => i.period.month === "2027-01")!;
    expect(january).toMatchObject({ total: 20_000, paid: 20_000, left: 0, status: "paid" });
    const spent = (await loadMonth(p.ctx, "2026-12")).filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0);
    expect(spent).toBe(20_000);
  });

  it("não deixa transferir a partir de um cartão", async () => {
    const p = await newPerson();
    const card = await p.card();
    await expect(
      saveTransfer(p.ctx, null, { fromWalletId: card, toWalletId: p.checking, amount: 100, date: "2026-12-20", description: null, invoiceMonth: null }),
    ).rejects.toThrow("cartão");
  });
});

describe("edição e exclusão", () => {
  it("renomear uma parcela renomeia a compra toda, sem mexer nos valores", async () => {
    const p = await newPerson();
    const card = await p.card();
    const [first] = await createTransaction(p.ctx, p.entry(card, { amount: 30_000, installments: 3, date: "2026-12-10" }));
    await updateTransaction(p.ctx, first, p.entry(card, { description: "Fone de ouvido", amount: 12_000, date: "2026-12-10", categoryId: p.category("compras") }));
    const [plan] = await listInstallmentPlans(p.ctx);
    expect(plan).toMatchObject({ description: "Fone de ouvido", categoryId: p.category("compras"), total: 32_000 });
  });

  it("apaga só as próximas parcelas e desfaz por inteiro", async () => {
    const p = await newPerson();
    const card = await p.card();
    const ids = await createTransaction(p.ctx, p.entry(card, { amount: 60_000, installments: 6, date: "2026-12-10" }));
    const removed = await deleteTransaction(p.ctx, ids[2], "following");
    expect(removed).toHaveLength(4);
    expect(await p.balance(card)).toBe(-20_000);
    // O navegador devolve as datas como texto; a restauração precisa aceitar.
    await restoreTransactions(p.ctx, JSON.parse(JSON.stringify(removed)));
    expect(await p.balance(card)).toBe(-60_000);
    // Um segundo clique em "Desfazer" não duplica.
    await restoreTransactions(p.ctx, JSON.parse(JSON.stringify(removed)));
    expect(await p.balance(card)).toBe(-60_000);
  });

  it("pagar adiantado registra o dia de hoje", async () => {
    const p = await newPerson();
    const [id] = await createTransaction(p.ctx, p.entry(p.checking, { date: "2026-12-28", paid: false }));
    await setPaid(p.ctx, id, true);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ date: "2026-12-20", status: "done" }]);
    expect(await p.balance(p.checking)).toBe(-10_000);
  });
});
