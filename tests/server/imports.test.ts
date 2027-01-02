import { describe, expect, it } from "vitest";
import { importRows, previewImport, undoImport, type ImportRow } from "@/server/services/imports";
import { addInvestmentEntry, listInvestments, saveInvestment } from "@/server/services/investments";
import { loadMonth } from "@/server/services/ledger";
import { createRecurring } from "@/server/services/recurring";
import { createTransaction, listPending, listTransfers, searchTransactions } from "@/server/services/transactions";
import { listInvoices, listWallets } from "@/server/services/wallets";
import { newPerson } from "./helpers";

const line = (description: string, amount: number, date: string, over: Partial<ImportRow> = {}): ImportRow => ({
  key: `csv:${description}:${date}:${amount}`, description, amount, date, categoryId: null, otherWalletId: null, fixed: null, ...over,
});

describe("importar extrato", () => {
  it("grava uma vez só, mesmo repetindo o arquivo, e desfaz", async () => {
    const p = await newPerson("2026-12-20");
    const rows = [line("MERCADO", -8_250, "2026-12-10", { categoryId: p.category("mercado") }), line("PIX RECEBIDO", 50_000, "2026-12-11")];
    const first = await importRows(p.ctx, p.checking, rows, null);
    expect(first.ids).toHaveLength(2);
    expect(await p.balance(p.checking)).toBe(41_750);

    expect((await previewImport(p.ctx, p.checking, rows)).map((r) => r.match.state)).toEqual(["imported", "imported"]);
    expect(await importRows(p.ctx, p.checking, rows, null)).toEqual({ ids: [], repeated: 2 });
    expect(await p.balance(p.checking)).toBe(41_750);

    expect(await undoImport(p.ctx, first.ids)).toBe(2);
    expect(await p.balance(p.checking)).toBe(0);
  });

  it("sugere categoria e avisa do que já foi anotado", async () => {
    const p = await newPerson("2026-12-20");
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Jantar", amount: 9_000, date: "2026-12-12" }));
    const [dinner, market] = await previewImport(p.ctx, p.checking, [line("RESTAURANTE SOL", -9_000, "2026-12-13"), line("Supermercado Lua", -4_000, "2026-12-13")]);
    expect(dinner.match).toEqual({ state: "similar", description: "Jantar", date: "2026-12-12" });
    expect(market).toMatchObject({ match: { state: "new" }, categoryId: p.category("mercado") });
  });

  it("confirma o fixo em vez de contar duas vezes, e desfazer devolve a pendência", async () => {
    const p = await newPerson("2026-12-20");
    const rule = await createRecurring({ ...p.ctx, today: "2026-12-01" }, {
      kind: "expense", description: "Internet", amount: 9_990, walletId: p.checking, categoryId: null, method: "boleto", frequency: "monthly", nextDate: "2026-12-15", endDate: null, autopay: false, investmentId: null,
    });
    const row = line("INTERNET FIBRA", -10_490, "2026-12-16");
    const [{ match }] = await previewImport(p.ctx, p.checking, [row]);
    expect(match).toEqual({ state: "fixed", recurringId: rule, date: "2026-12-15", description: "Internet" });

    const { ids } = await importRows(p.ctx, p.checking, [{ ...row, fixed: { recurringId: rule, date: "2026-12-15" } }], null);
    expect(await listPending(p.ctx, "2026-12-31")).toEqual([]);
    expect(await p.balance(p.checking)).toBe(-10_490);
    await undoImport(p.ctx, ids);
    expect(await listPending(p.ctx, "2026-12-31")).toHaveLength(1);
  });

  it("a aplicação do investimento fixo vai para o investimento, e a que já está lá não entra como gasto", async () => {
    const p = await newPerson("2026-12-20");
    const investmentId = await saveInvestment(p.ctx, null, { name: "CDB do banco", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null });
    const rule = await createRecurring({ ...p.ctx, today: "2026-12-01" }, {
      kind: "investment", description: "", amount: 12_000, walletId: p.checking, categoryId: null, method: "transfer", frequency: "monthly",
      nextDate: "2026-12-15", endDate: null, autopay: false, investmentId,
    });
    const row = line("APLICACAO CDB DO BANCO", -12_500, "2026-12-16");
    const [{ match }] = await previewImport(p.ctx, p.checking, [row]);
    expect(match).toEqual({ state: "fixed", recurringId: rule, date: "2026-12-15", description: "CDB do banco" });

    const invested = async () => (await listInvestments(p.ctx)).positions[0].position.invested;
    const send = () => importRows(p.ctx, p.checking, [{ ...row, fixed: { recurringId: rule, date: "2026-12-15" } }], null);
    const { ids } = await send();
    expect([ids.length, await invested(), await p.balance(p.checking)]).toEqual([1, 12_500, -12_500]);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ kind: "investment", status: "done", amount: 12_500, date: "2026-12-16" }]);
    expect((await previewImport(p.ctx, p.checking, [row]))[0].match).toEqual({ state: "similar", description: "CDB do banco", date: "2026-12-16" });
    expect(await send()).toEqual({ ids: [], repeated: 1 });

    expect(await undoImport(p.ctx, ids)).toBe(1);
    expect([await invested(), await p.balance(p.checking)]).toEqual([0, 0]);
    expect(await listPending(p.ctx, "2026-12-31")).toMatchObject([{ kind: "investment", date: "2026-12-15" }]);

    // O que a pessoa anotou direto em Investimentos também é reconhecido, na ida e na volta.
    await addInvestmentEntry(p.ctx, investmentId, { kind: "deposit", amount: 70_000, date: "2026-12-04", walletId: p.checking });
    await addInvestmentEntry(p.ctx, investmentId, { kind: "withdrawal", amount: 30_000, date: "2026-12-08", walletId: p.checking });
    const manual = await previewImport(p.ctx, p.checking, [line("APLICACAO", -70_000, "2026-12-04"), line("RESGATE", 30_000, "2026-12-08"), line("OUTRA COISA", 70_000, "2026-12-04")]);
    expect(manual.map((r) => r.match.state)).toEqual(["similar", "similar", "new"]);
  });

  it("pagamento de fatura vira transferência para o cartão", async () => {
    const p = await newPerson("2026-12-20");
    const card = await p.card();
    await createTransaction(p.ctx, p.entry(card, { amount: 30_000, date: "2026-11-10", method: "credit" }));
    const row = line("PAGAMENTO DE FATURA", -30_000, "2026-12-05");
    const [preview] = await previewImport(p.ctx, p.checking, [row]);
    expect(preview).toMatchObject({ otherWalletId: card, categoryId: null });
    await importRows(p.ctx, p.checking, [{ ...row, otherWalletId: card }], null);
    expect(await listTransfers(p.ctx, { walletId: card })).toMatchObject([{ amount: 30_000, invoiceMonth: "2026-12" }]);
    expect(await p.balance(card)).toBe(0);

    // O mesmo pagamento aparece no extrato do cartão: não pode entrar de novo.
    const [other] = await previewImport(p.ctx, card, [line("Pagamento recebido", 30_000, "2026-12-05")]);
    expect(other).toMatchObject({ match: { state: "similar" }, otherWalletId: p.checking });
  });

  it("fatura do cartão: tudo cai na fatura escolhida e a parcela antiga conta no mês certo", async () => {
    const p = await newPerson("2026-12-20");
    const card = await p.card();
    await importRows(p.ctx, card, [line("LOJA 04/10", -20_000, "2026-09-14"), line("CINEMA", -6_000, "2026-12-08")], "2027-01");
    const wallet = (await listWallets(p.ctx)).find((w) => w.id === card)!;
    const invoice = (await listInvoices(p.ctx, { id: card, cycle: wallet.card! })).find((i) => i.period.month === "2027-01");
    expect(invoice?.total).toBe(26_000);
    expect((await searchTransactions(p.ctx, "loja")).map((e) => e.date)).toEqual(["2026-12-14"]);
  });

  it("recusa um arquivo que cobre mais de dez anos e diz quais são as datas", async () => {
    const p = await newPerson("2026-12-20");
    const preview = (from: string) => previewImport(p.ctx, p.checking, [line("PADARIA", -500, "2026-12-10"), line("MERCADO", -900, from)]);
    expect(await preview("2016-12-10")).toHaveLength(2);
    await expect(preview("2016-12-09")).rejects.toThrow("Este arquivo vai de 09/12/2016 a 10/12/2026. Dá para importar até 10 anos por vez.");
  });

  it("não importa na conta de outra pessoa nem usa a categoria dela", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    await expect(importRows(beto.ctx, ana.checking, [line("X", -100, "2026-12-01")], null)).rejects.toThrow();
    await expect(previewImport(beto.ctx, ana.checking, [line("X", -100, "2026-12-01")])).rejects.toThrow();
    await expect(importRows(beto.ctx, beto.checking, [line("X", -100, "2026-12-01", { otherWalletId: ana.checking })], null)).rejects.toThrow();
    const { ids } = await importRows(beto.ctx, beto.checking, [line("X", -100, "2026-12-01", { categoryId: ana.category("mercado") })], null);
    expect((await searchTransactions(beto.ctx, "x"))[0].categoryId).toBeNull();
    expect(await undoImport(ana.ctx, ids)).toBe(0);
    expect(await beto.balance(beto.checking)).toBe(-100);
  });
});
