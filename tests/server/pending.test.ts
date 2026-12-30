import { describe, expect, it } from "vitest";
import { createRecurring } from "@/server/services/recurring";
import {
  createTransaction, leftBehind, listPending, listTransfers, saveTransfer, searchTransactions, settleAll, unsettle,
} from "@/server/services/transactions";
import { listInvoices } from "@/server/services/wallets";
import { newPerson } from "./helpers";

describe("pendentes", () => {
  it("traz o que ficou para trás e confirma tudo de uma vez, com volta", async () => {
    const p = await newPerson("2026-12-20");
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Conserto", date: "2026-11-28", amount: 20_000, paid: false }));
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Futuro", date: "2026-12-26", paid: false }));
    await createRecurring({ ...p.ctx, today: "2026-10-01" }, {
      kind: "expense", description: "Internet", amount: 9_990, walletId: p.checking, categoryId: null, method: "boleto", frequency: "monthly", nextDate: "2026-10-15", endDate: null, autopay: false, investmentId: null,
    });
    const names = async () => (await listPending(p.ctx, "2026-12-31")).map((e) => `${e.date} ${e.description}`);
    const before = ["2026-10-15 Internet", "2026-11-15 Internet", "2026-11-28 Conserto", "2026-12-15 Internet", "2026-12-26 Futuro"];
    expect(await names()).toEqual(before);

    const settled = await settleAll(p.ctx);
    expect(await names()).toEqual(["2026-12-26 Futuro"]);
    expect(await p.balance(p.checking)).toBe(-20_000 - 3 * 9_990);
    expect(await settleAll(p.ctx)).toEqual({ paid: [], confirmed: [] });

    await unsettle(p.ctx, settled);
    expect(await names()).toEqual(before);
    expect(await p.balance(p.checking)).toBe(0);
  });

  it("confirma só o que está na lista que a pessoa vê", async () => {
    const p = await newPerson();
    for (const [description, walletId] of [["Luz", p.checking], ["Feira", p.cash]] as const) {
      await createTransaction(p.ctx, p.entry(walletId, { description, date: "2026-12-10", paid: false }));
    }
    const pending = () => listPending(p.ctx, "2026-12-31");
    const onScreen = (await pending()).filter((e) => e.walletId === p.cash).map((e) => e.key);
    expect(await settleAll(p.ctx, onScreen)).toEqual({ paid: [expect.any(String)], confirmed: [] });
    expect((await pending()).map((e) => e.description)).toEqual(["Luz"]);
    expect([await p.balance(p.checking), await p.balance(p.cash)]).toEqual([0, -10_000]);
  });

  it("o que ficou para trás continua contando depois de meses; receita, cartão e o mês atual ficam de fora", async () => {
    const p = await newPerson();
    const owe = (description: string, date: string, kind: "expense" | "income" = "expense") =>
      createTransaction(p.ctx, p.entry(p.checking, { description, date, kind, paid: false }));
    await owe("Dentista", "2026-11-28");
    await owe("Conserto", "2026-06-10");
    await owe("Deste mês", "2026-12-05");
    await owe("Reembolso", "2026-11-10", "income");
    await createRecurring(p.at("2026-10-01"), {
      kind: "expense", description: "Filmes", amount: 4_000, walletId: await p.card(), categoryId: null, method: "credit", frequency: "monthly", nextDate: "2026-10-15", endDate: null, autopay: false, investmentId: null,
    });
    expect((await leftBehind(p.ctx)).map((e) => `${e.date} ${e.description}`)).toEqual(["2026-06-10 Conserto", "2026-11-28 Dentista"]);
  });

  it("não mexe no que é de outra pessoa", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    const [id] = await createTransaction(ana.ctx, ana.entry(ana.checking, { amount: 5_000 }));
    await unsettle(beto.ctx, { paid: [id], confirmed: [id] });
    expect(await ana.balance(ana.checking)).toBe(-5_000);
  });
});

describe("transferências", () => {
  it("corrigir o valor de um pagamento mantém a mesma fatura", async () => {
    const p = await newPerson("2026-12-20");
    const card = await p.card();
    await createTransaction(p.ctx, p.entry(card, { amount: 50_000, date: "2026-11-10", method: "credit" }));
    await createTransaction(p.ctx, p.entry(card, { amount: 30_000, date: "2026-12-10", method: "credit" }));
    const input = { fromWalletId: p.checking, toWalletId: card, amount: 50_000, date: "2026-12-05", description: null, invoiceMonth: null };
    const id = await saveTransfer(p.ctx, null, input);
    expect((await listTransfers(p.ctx))[0]).toMatchObject({ id, invoiceMonth: "2026-12", amount: 50_000 });
    await saveTransfer(p.ctx, id, { ...input, amount: 49_000 });
    expect(await listTransfers(p.ctx)).toMatchObject([{ id, invoiceMonth: "2026-12", amount: 49_000 }]);
    const invoices = await listInvoices(p.ctx, { id: card, cycle: { closingDay: 27, dueDay: 5 } });
    expect(invoices.find((i) => i.period.month === "2026-12")).toMatchObject({ left: 1_000 });
  });

  it("filtra por conta e período", async () => {
    const p = await newPerson("2026-12-20");
    const move = (date: string) => saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 1_000, date, description: null, invoiceMonth: null });
    await move("2026-11-30");
    await move("2026-12-01");
    expect(await listTransfers(p.ctx, { from: "2026-12-01", to: "2026-12-31" })).toHaveLength(1);
    expect(await listTransfers(p.ctx, { walletId: await p.card() })).toHaveLength(0);
  });

  it("a busca acha a transferência em qualquer mês, sem ligar para acento", async () => {
    const p = await newPerson();
    const move = (description: string, date: string) => saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 1_000, date, description, invoiceMonth: null });
    await move("Poupança do João", "2026-03-10");
    await move("100% guardado", "2026-12-10");
    const find = async (text: string) => (await listTransfers(p.ctx, { text })).map((t) => t.description);
    expect(await find("POUPANCA do joao")).toEqual(["Poupança do João"]);
    expect(await find("%")).toEqual(["100% guardado"]);
    expect(await find("aluguel")).toEqual([]);
  });
});

describe("busca", () => {
  it("ignora acento e maiúscula, e trata % como texto", async () => {
    const p = await newPerson();
    for (const description of ["Açaí na praça", "Desconto 10%", "Padaria São João"]) await createTransaction(p.ctx, p.entry(p.checking, { description }));
    const find = async (text: string) => (await searchTransactions(p.ctx, text)).map((e) => e.description);
    expect(await find("acai")).toEqual(["Açaí na praça"]);
    expect(await find("SÃO JOAO")).toEqual(["Padaria São João"]);
    expect(await find("%")).toEqual(["Desconto 10%"]);
  });
});
