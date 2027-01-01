import { describe, expect, it } from "vitest";
import { monthOf } from "@/domain/dates";
import { needsConfirming, tally } from "@/domain/ledger";
import { usualSpending } from "@/domain/outlook";
import type { Ctx } from "@/server/context";
import { loadHistory, loadLedger, loadMonth, priceChanges, registerDue } from "@/server/services/ledger";
import {
  createRecurring, deleteRecurring, expenseFrequencies, listRecurring, recurringCalendar, setRecurringPaused, updateRecurring, type RecurringInput,
} from "@/server/services/recurring";
import {
  confirmOccurrence, createTransaction, deleteTransaction, leftBehind, listPending, restoreTransactions, setPaid, skipOccurrence, unconfirmOccurrence, unskipOccurrence,
} from "@/server/services/transactions";
import { newPerson } from "./helpers";

/** O livro-caixa vem do mais novo para o mais antigo; aqui é mais fácil ler na ordem do tempo. */
const inOrder = <T extends { date: string }>(entries: T[]) => [...entries].sort((a, b) => a.date.localeCompare(b.date));

const rule = (walletId: string, changes: Partial<RecurringInput> = {}): RecurringInput => ({
  kind: "expense", description: "Aluguel", amount: 120_000, walletId, categoryId: null, method: "pix", frequency: "monthly",
  nextDate: "2026-12-10", endDate: null, autopay: false, investmentId: null, ...changes,
});

describe("gastos e receitas fixas", () => {
  it("a soma dos próximos 12 meses respeita o fim da regra", async () => {
    const p = await newPerson("2026-12-10");
    await createRecurring(p.ctx, rule(p.checking));
    await createRecurring(p.ctx, rule(p.checking, { description: "Curso", amount: 40_000, nextDate: "2027-03-10", endDate: "2027-07-10" }));
    const rules = await listRecurring(p.ctx);
    expect(rules.map((r) => [r.description, r.perMonth, r.yearAhead])).toEqual([["Aluguel", 120_000, 1_440_000], ["Curso", 40_000, 200_000]]);
  });

  it("a conta anual pesa só no mês dela, e inteira", async () => {
    const p = await newPerson("2027-01-01");
    await createRecurring(p.ctx, rule(p.checking, { nextDate: "2027-01-10" }));
    await createRecurring(p.ctx, rule(p.checking, { description: "Antivírus", amount: 24_000, frequency: "yearly", nextDate: "2027-10-22", autopay: true }));
    expect((await listRecurring(p.ctx)).map((r) => [r.description, r.perMonth, r.yearAhead])).toEqual([["Aluguel", 120_000, 1_440_000], ["Antivírus", 0, 24_000]]);
    const months = ["2027-09", "2027-10", "2027-11", "2028-10"];
    const spent = await Promise.all(months.map(async (month) => tally(await loadMonth(p.ctx, month), "expense").total));
    expect(spent).toEqual([120_000, 144_000, 120_000, 144_000]);
  });

  it("o que uma categoria costuma custar sai só dos meses que já acabaram", async () => {
    const p = await newPerson("2026-12-30");
    const usual = async (ctx: Ctx, month: string) => {
      const found = usualSpending((await loadHistory(ctx, month)).whole, await expenseFrequencies(ctx, month));
      return ["mercado", "educacao"].map((slug) => found.get(p.category(slug)) ?? null);
    };
    // Começou no meio de setembro, e por isso setembro também fica de fora.
    for (const [date, amount] of [["2026-09-20", 5_000], ["2026-10-12", 78_000], ["2026-11-12", 82_000], ["2026-12-12", 30_000]] as const) {
      await createTransaction(p.ctx, p.entry(p.checking, { date, amount, categoryId: p.category("mercado") }));
    }
    await createRecurring(p.ctx, rule(p.checking, { description: "Curso", amount: 25_000, categoryId: p.category("educacao"), nextDate: "2027-02-08", endDate: "2027-07-08", autopay: true }));
    // Dezembro ainda não acabou, e o curso nem começou: nenhum dos dois entra na conta dos meses futuros.
    for (const month of ["2026-12", "2027-01", "2027-03", "2028-01"]) expect(await usual(p.ctx, month), month).toEqual([80_000, null]);
    expect(await usual(p.ctx, "2026-11")).toEqual([78_000, null]);

    // Em março, a única mensalidade paga vale inteira. Em agosto o curso já acabou.
    const march = p.at("2027-03-10");
    await registerDue(march);
    expect((await usual(march, "2027-03"))[1]).toBe(25_000);
    expect((await usual(march, "2027-08"))[1]).toBeNull();
  });

  it("o mês em que a pessoa começou fica fora das médias, mas o que venceu nele não some", async () => {
    const p = await newPerson("2026-12-29");
    const history = async (today: string) => {
      const { whole, since } = await loadHistory(p.at(today), today.slice(0, 7));
      return { since, late: (await leftBehind(p.at(today))).map((e) => e.description), months: [...new Set(whole.map((e) => monthOf(e.date)))].sort() };
    };
    expect(await history("2026-12-29")).toEqual({ since: null, late: [], months: [] });

    // Só com fixos e parcelas, vale o primeiro deles.
    await createRecurring(p.ctx, rule(p.checking, { description: "Internet", amount: 10_000, nextDate: "2026-10-15", autopay: true }));
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Geladeira", date: "2026-11-10", amount: 60_000, installments: 3 }));
    expect(await history("2026-12-29")).toEqual({ since: "2026-10-15", late: [], months: ["2026-11"] });

    // A primeira compra mostra que as datas antigas eram só do cadastro.
    await createRecurring(p.ctx, rule(p.checking, { description: "Água", amount: 6_000, nextDate: "2026-12-31" }));
    await createTransaction(p.ctx, p.entry(p.checking));
    expect(await history("2027-01-20")).toMatchObject({ since: "2026-12-29", late: ["Geladeira", "Água"], months: [] });
    expect(await history("2027-03-20")).toMatchObject({ since: "2026-12-29", months: ["2027-01", "2027-02"] });
  });

  it("o que é pago sozinho não espera confirmação, a não ser que volte para pendente", async () => {
    const p = await newPerson("2027-01-01");
    await createRecurring(p.ctx, rule(p.checking, { nextDate: "2027-01-10" }));
    const films = await createRecurring(p.ctx, rule(p.checking, { description: "Filmes", amount: 4_000, nextDate: "2027-01-08", autopay: true }));
    const waiting = async (ctx: Ctx) => (await listPending(ctx, "2027-01-31")).filter((e) => needsConfirming(e, new Set([films]))).map((e) => e.description).sort();
    expect(await waiting(p.ctx)).toEqual(["Aluguel"]);

    const later = p.at("2027-01-09");
    await registerDue(later);
    expect(await waiting(later)).toEqual(["Aluguel"]);
    const paid = (await loadMonth(later, "2027-01")).find((e) => e.description === "Filmes");
    await setPaid(later, paid!.transactionId!, false);
    expect(await waiting(later)).toEqual(["Aluguel", "Filmes"]);
  });

  it("débito automático vira transação paga uma única vez, mesmo rodando várias", async () => {
    const p = await newPerson("2026-10-10");
    await createRecurring(p.ctx, rule(p.checking, { nextDate: "2026-10-10", autopay: true }));
    const later = p.at("2026-12-20");
    await Promise.all([registerDue(later), registerDue(later), registerDue(later)]);
    expect(await registerDue(later)).toBe(0);
    const entries = await loadLedger(later, "2026-10-01", "2027-01-31");
    expect(inOrder(entries).map((e) => [e.date, e.status])).toEqual([
      ["2026-10-10", "done"], ["2026-11-10", "done"], ["2026-12-10", "done"], ["2027-01-10", "pending"],
    ]);
    expect(await p.balance(p.checking, "2026-12-20")).toBe(-360_000);
  });

  it("sem débito automático fica pendente até confirmar, com o valor que veio", async () => {
    const p = await newPerson();
    const id = await createRecurring(p.ctx, rule(p.checking, { description: "Conta de luz", amount: 18_000 }));
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ status: "pending", amount: 18_000, transactionId: null }]);
    const transactionId = await confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-10", amount: 21_345 });
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ status: "done", amount: 21_345, date: "2026-12-10" }]);
    await expect(confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-10" })).rejects.toThrow("já estava confirmado");
    await expect(confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-11" })).rejects.toThrow("não faz parte");
    await unconfirmOccurrence(p.ctx, transactionId);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ status: "pending" }]);
  });

  it("o que é pago sozinho, devolvido para pendente, fica esperando: não some nem volta pago", async () => {
    const p = await newPerson();
    await createRecurring(p.ctx, rule(p.checking, { autopay: true }));
    const [{ transactionId, occurrenceDate }] = await loadMonth(p.ctx, "2026-12");
    await setPaid(p.ctx, transactionId!, false, occurrenceDate!);
    expect(await registerDue(p.ctx)).toBe(0);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ transactionId, status: "pending", date: "2026-12-10" }]);
    expect(await recurringCalendar(p.ctx, "2026-12-01", "2026-12-31")).toMatchObject([{ date: "2026-12-10", done: false }]);
    expect(await p.balance(p.checking)).toBe(0);
    await setPaid(p.ctx, transactionId!, true);
    expect(await p.balance(p.checking)).toBe(-120_000);
  });

  it("não apaga um pagamento que o fixo não voltaria a prever", async () => {
    const p = await newPerson();
    const auto = await createRecurring(p.ctx, rule(p.checking, { description: "Automático", autopay: true }));
    const [moved, paused] = [await createRecurring(p.ctx, rule(p.checking, { description: "Mudou de dia" })), await createRecurring(p.ctx, rule(p.checking, { description: "Pausado" }))];
    const [first] = await loadMonth(p.ctx, "2026-12");
    const paid = [first.transactionId!, await confirmOccurrence(p.ctx, { recurringId: moved, date: "2026-12-10" }), await confirmOccurrence(p.ctx, { recurringId: paused, date: "2026-12-10" })];
    await updateRecurring(p.ctx, moved, rule(p.checking, { description: "Mudou de dia", nextDate: "2027-01-15" }));
    await setRecurringPaused(p.ctx, paused, true);
    for (const id of paid) await expect(unconfirmOccurrence(p.ctx, id)).rejects.toThrow("não volta para pendente");
    expect(await p.balance(p.checking)).toBe(-360_000);

    // Adiantado, o automático ainda não chegou no dia: desfazer devolve a previsão.
    await unconfirmOccurrence(p.ctx, await confirmOccurrence(p.ctx, { recurringId: auto, date: "2027-01-10" }));
    expect((await loadMonth(p.ctx, "2027-01")).filter((e) => e.recurringId === auto)).toMatchObject([{ status: "pending", transactionId: null }]);
  });

  it("o calendário mostra o que foi pago de verdade, mesmo depois de o fixo mudar", async () => {
    const p = await newPerson();
    const id = await createRecurring(p.ctx, rule(p.checking, { description: "Luz", amount: 18_000 }));
    await confirmOccurrence(p.ctx, { recurringId: id, date: "2026-12-10", amount: 21_345 });
    const calendar = async () => (await recurringCalendar(p.ctx, "2026-12-01", "2027-01-31")).map(({ date, amount, done }) => [date, amount, done]);
    expect(await calendar()).toEqual([["2026-12-10", 21_345, true], ["2027-01-10", 18_000, false]]);
    await updateRecurring(p.ctx, id, rule(p.checking, { description: "Luz", amount: 19_000, nextDate: "2027-01-15" }));
    expect(await calendar()).toEqual([["2026-12-10", 21_345, true], ["2027-01-15", 19_000, false]]);
    await setRecurringPaused(p.ctx, id, true);
    expect(await calendar()).toEqual([["2026-12-10", 21_345, true]]);
  });

  it("o erro do fim fala a língua de cada tipo", async () => {
    const p = await newPerson();
    await expect(createRecurring(p.ctx, rule(p.checking, { endDate: "2026-12-01" }))).rejects.toThrow("depois do próximo vencimento");
    await expect(createRecurring(p.ctx, rule(p.checking, { kind: "income", endDate: "2026-12-01" }))).rejects.toThrow("depois do próximo recebimento");
  });

  it("apagar um lançamento de fixo não faz ele voltar; desfazer traz de volta", async () => {
    const p = await newPerson();
    await createRecurring(p.ctx, rule(p.checking, { autopay: true }));
    const [entry] = await loadMonth(p.ctx, "2026-12");
    const removed = await deleteTransaction(p.ctx, entry.transactionId!);
    expect(await registerDue(p.ctx)).toBe(0);
    expect(await loadMonth(p.ctx, "2026-12")).toEqual([]);
    await restoreTransactions(p.ctx, removed);
    expect(await loadMonth(p.ctx, "2026-12")).toHaveLength(1);
  });

  it("pular um mês tira só aquele mês", async () => {
    const p = await newPerson();
    const id = await createRecurring(p.ctx, rule(p.checking));
    await skipOccurrence(p.ctx, id, "2026-12-10");
    expect(await loadMonth(p.ctx, "2026-12")).toEqual([]);
    expect(await loadMonth(p.ctx, "2027-01")).toHaveLength(1);
    await unskipOccurrence(p.ctx, id, "2026-12-10");
    expect(await loadMonth(p.ctx, "2026-12")).toHaveLength(1);
  });

  it("mudar o valor vale daqui para a frente e não refaz o passado", async () => {
    const p = await newPerson("2026-10-10");
    const id = await createRecurring(p.ctx, rule(p.checking, { description: "Streaming", amount: 3_990, nextDate: "2026-10-10", autopay: true }));
    const later = p.at("2026-12-05");
    await registerDue(later);
    const [current] = await listRecurring(later);
    expect(current.nextDate).toBe("2026-12-10");
    await updateRecurring(later, id, rule(p.checking, { description: "Streaming", amount: 4_490, nextDate: "2026-12-15", autopay: true }));
    const end = p.at("2026-12-31");
    await registerDue(end);
    const entries = await loadLedger(end, "2026-10-01", "2026-12-31");
    expect(inOrder(entries).map((e) => [e.date, e.amount])).toEqual([["2026-10-10", 3_990], ["2026-11-10", 3_990], ["2026-12-15", 4_490]]);
    expect(await priceChanges(end, "2026-12")).toMatchObject([{ before: 3_990, after: 4_490 }]);
  });

  it("o tempo pausado não vira cobrança ao retomar", async () => {
    const p = await newPerson("2026-08-31");
    const id = await createRecurring(p.ctx, rule(p.checking, { nextDate: "2026-08-31", autopay: true }));
    await setRecurringPaused(p.at("2026-09-02"), id, true);
    expect(await loadMonth(p.at("2026-11-15"), "2026-11")).toEqual([]);
    await setRecurringPaused(p.at("2026-11-15"), id, false);
    const end = p.at("2026-12-31");
    await registerDue(end);
    // Volta no fim do mês, sem "perder" o dia 31 por causa de novembro.
    expect(inOrder(await loadLedger(end, "2026-08-01", "2026-12-31")).map((e) => e.date)).toEqual(["2026-08-31", "2026-11-30", "2026-12-31"]);
  });

  it("excluir a regra mantém o que já foi pago", async () => {
    const p = await newPerson();
    const id = await createRecurring(p.ctx, rule(p.checking, { autopay: true }));
    await deleteRecurring(p.ctx, id);
    expect(await listRecurring(p.ctx)).toEqual([]);
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ status: "done", recurringId: null }]);
    expect(await loadMonth(p.ctx, "2027-01")).toEqual([]);
  });

  it("fixo no cartão entra na fatura certa", async () => {
    const p = await newPerson("2026-12-28");
    const card = await p.card();
    await createRecurring(p.ctx, rule(card, { nextDate: "2026-12-28", autopay: true }));
    expect(await loadMonth(p.ctx, "2026-12")).toMatchObject([{ onCard: true, method: "credit", invoiceMonth: "2027-02" }]);
  });
});
