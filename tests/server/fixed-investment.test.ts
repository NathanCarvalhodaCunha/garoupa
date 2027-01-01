import { describe, expect, it } from "vitest";
import { tally } from "@/domain/ledger";
import { monthOutlook } from "@/domain/outlook";
import { listGoals, saveGoal } from "@/server/services/goals";
import { deleteInvestment, deleteInvestmentEntry, listInvestmentMoves, listInvestments, saveInvestment, type InvestmentInput } from "@/server/services/investments";
import { loadMonth, registerDue, savedInMonth } from "@/server/services/ledger";
import { resetData } from "@/server/services/preferences";
import {
  createRecurring, deleteRecurring, listRecurring, recurringCalendar, setRecurringPaused, updateRecurring, type RecurringInput,
} from "@/server/services/recurring";
import {
  confirmOccurrence, createTransaction, listPending, searchTransactions, settleAll, skipOccurrence, unconfirmOccurrence, unsettle,
} from "@/server/services/transactions";
import { listWallets, removeWallet } from "@/server/services/wallets";
import { newPerson } from "./helpers";

const CDB: InvestmentInput = { name: "CDB do banco", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null };

/** Uma pessoa que recebeu R$ 3.000 e separa R$ 120 todo dia 10 para um CDB. */
async function saver(changes: Partial<RecurringInput> = {}, today = "2026-12-20") {
  const p = await newPerson(today);
  await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", description: "Salário", amount: 300_000, date: "2026-12-01" }));
  const investmentId = await saveInvestment(p.ctx, null, CDB);
  const input: RecurringInput = {
    kind: "investment", description: "", amount: 12_000, walletId: p.checking, categoryId: null, method: "pix", frequency: "monthly",
    nextDate: "2026-12-10", endDate: null, autopay: false, investmentId, ...changes,
  };
  const recurringId = await createRecurring(p.at("2026-12-01"), input);
  return {
    ...p, investmentId, input, recurringId,
    confirm: (date = "2026-12-10", more: { amount?: number; paidOn?: string } = {}) => confirmOccurrence(p.ctx, { recurringId, date, ...more }),
    invested: async (id = investmentId) => (await listInvestments(p.ctx)).positions.find((i) => i.id === id)?.position.invested,
    outlook: async () => monthOutlook({ month: "2026-12", today, entries: await loadMonth(p.ctx, "2026-12"), history: [], limit: null, saved: await savedInMonth(p.ctx, "2026-12") }),
    pending: async () => (await listPending(p.ctx, "2026-12-31")).map((e) => `${e.date} ${e.description}`),
  };
}

describe("investimento fixo", () => {
  it("espera a confirmação e, confirmado, sai da conta e entra no investimento e na meta", async () => {
    const p = await saver();
    await saveGoal(p.ctx, null, { name: "Reserva", target: 100_000, deadline: null, color: "mico", investmentId: p.investmentId });
    expect(await p.pending()).toEqual(["2026-12-10 CDB do banco"]);
    expect(await p.outlook()).toMatchObject({ spent: 0, upcoming: 12_000, investing: 12_000, saved: 0, free: 288_000 });
    expect(await p.balance(p.checking)).toBe(300_000);

    const id = await p.confirm();
    expect(await p.pending()).toEqual([]);
    expect(await p.outlook()).toMatchObject({ spent: 0, upcoming: 0, investing: 0, saved: 12_000, free: 288_000 });
    expect(await p.balance(p.checking)).toBe(288_000);
    expect(await p.invested()).toBe(12_000);
    expect((await listGoals(p.ctx))[0].plan.saved).toBe(12_000);

    const month = await loadMonth(p.ctx, "2026-12");
    expect(month.find((e) => e.kind === "investment")).toMatchObject({ transactionId: null, depositId: id, status: "done", description: "CDB do banco", categoryId: null });
    expect(tally(month, "expense").total).toBe(0);
    expect(await recurringCalendar(p.ctx, "2026-12-01", "2027-01-31")).toMatchObject([{ date: "2026-12-10", done: true }, { date: "2027-01-10", done: false }]);
    expect(await listRecurring(p.ctx)).toMatchObject([{ kind: "investment", investmentId: p.investmentId, method: "transfer", nextDate: "2027-01-10", perMonth: 12_000, yearAhead: 144_000 }]);
    await expect(p.confirm()).rejects.toThrow();
    expect(await p.invested()).toBe(12_000);
  });

  it("a previsão da meta segue as aplicações marcadas, pagas ou não", async () => {
    const p = await saver();
    await saveGoal(p.ctx, null, { name: "Reserva", target: 60_000, deadline: "2027-06-30", color: "mico", investmentId: p.investmentId });
    const plan = async (ctx = p.ctx) => (await listGoals(ctx))[0].plan;
    // Cinco de R$ 120, contando a de dezembro, que venceu e espera a confirmação.
    expect(await plan()).toMatchObject({ saved: 0, fixed: 12_000, expectedMonth: "2027-04", late: false });
    await p.confirm();
    expect(await plan()).toMatchObject({ saved: 12_000, fixed: 12_000, expectedMonth: "2027-04" });
    // No dia de aplicar, antes de confirmar, nada muda.
    expect(await plan(p.at("2027-01-10"))).toMatchObject({ saved: 12_000, expectedMonth: "2027-04", late: false });
    // Adiantada, a de janeiro já está guardada e não conta duas vezes; pulada, a de fevereiro atrasa um mês.
    await p.confirm("2027-01-10");
    expect(await plan()).toMatchObject({ saved: 24_000, expectedMonth: "2027-04" });
    await skipOccurrence(p.ctx, p.recurringId, "2027-02-10");
    expect(await plan()).toMatchObject({ expectedMonth: "2027-05", late: false });

    // Um segundo fixo no mesmo lugar soma, na frequência dele; noutro lugar, não.
    const { frequency, ...weekly } = { ...p.input, nextDate: "2026-12-21", amount: 1_000 };
    const extra = await createRecurring(p.ctx, { ...weekly, frequency: "weekly" });
    expect(await plan()).toMatchObject({ fixed: 12_000 + 4_333, uneven: false, expectedMonth: "2027-04" });
    await updateRecurring(p.ctx, extra, { ...weekly, frequency: "yearly" });
    expect(await plan()).toMatchObject({ uneven: true });
    const other = await saveInvestment(p.ctx, null, { ...CDB, name: "Tesouro" });
    await updateRecurring(p.ctx, extra, { ...weekly, frequency, amount: 90_000, investmentId: other });
    expect(await plan()).toMatchObject({ fixed: 12_000, expectedMonth: "2027-05" });

    // Parado, ele não promete nada: volta a valer a média do que já foi guardado.
    await setRecurringPaused(p.ctx, p.recurringId, true);
    expect(await plan()).toMatchObject({ fixed: null, pace: 24_000, expectedMonth: "2027-02" });
  });

  it("aceita outro valor e outro dia, mas não um dia que ainda não chegou", async () => {
    const p = await saver();
    await p.confirm("2026-12-10", { amount: 9_000, paidOn: "2026-12-18" });
    expect((await loadMonth(p.ctx, "2026-12")).find((e) => e.kind === "investment")).toMatchObject({ amount: 9_000, date: "2026-12-18", occurrenceDate: "2026-12-10" });
    expect((await listRecurring(p.ctx))[0].amount).toBe(12_000);
    await expect(p.confirm("2027-01-10", { paidOn: "2027-01-10" })).rejects.toThrow("no futuro");
    // Adiantar a do mês que vem vale: ela entra com a data de hoje.
    await p.confirm("2027-01-10");
    expect(await p.invested()).toBe(21_000);
    expect((await listRecurring(p.ctx))[0].nextDate).toBe("2027-02-10");
  });

  it("dá para desfazer, pular e confirmar tudo de uma vez", async () => {
    const p = await saver();
    await unconfirmOccurrence(p.ctx, await p.confirm());
    expect([await p.balance(p.checking), await p.invested(), await p.pending()]).toEqual([300_000, 0, ["2026-12-10 CDB do banco"]]);

    await createTransaction(p.ctx, p.entry(p.checking, { description: "Conserto", amount: 20_000, date: "2026-12-05", paid: false }));
    const settled = await settleAll(p.ctx);
    expect([await p.balance(p.checking), await p.invested(), await p.pending()]).toEqual([268_000, 12_000, []]);
    await unsettle(p.ctx, settled);
    expect([await p.balance(p.checking), await p.invested()]).toEqual([300_000, 0]);
    expect((await p.pending()).sort()).toEqual(["2026-12-05 Conserto", "2026-12-10 CDB do banco"]);

    await skipOccurrence(p.ctx, p.recurringId, "2026-12-10");
    expect(await p.pending()).toEqual(["2026-12-05 Conserto"]);
  });

  it("aplicado sozinho, entra uma vez por mês mesmo rodando várias", async () => {
    const p = await saver({ autopay: true });
    const later = p.at("2027-02-15");
    await registerDue(later);
    await registerDue(later);
    const { positions } = await listInvestments(later);
    expect(positions[0].entries.map((e) => [e.date, e.amount, e.walletId])).toEqual([
      ["2027-02-10", 12_000, p.checking], ["2027-01-10", 12_000, p.checking], ["2026-12-10", 12_000, p.checking],
    ]);
    expect(await p.balance(p.checking, "2027-02-15")).toBe(264_000);
  });

  it("aplicado sozinho não volta para pendente: só sai se a pessoa excluir a aplicação", async () => {
    const p = await saver({ autopay: true });
    await registerDue(p.ctx);
    const [{ id }] = (await listInvestments(p.ctx)).positions[0].entries;
    await expect(unconfirmOccurrence(p.ctx, id)).rejects.toThrow("exclua a aplicação em Investimentos");
    expect(await p.invested()).toBe(12_000);
  });

  it("aparece uma vez só no extrato da conta, com ou sem o fixo que a criou", async () => {
    const p = await saver();
    const id = await p.confirm();
    const statement = async () => ({
      ledger: (await loadMonth(p.ctx, "2026-12")).filter((e) => e.kind === "investment").map((e) => e.depositId),
      moves: (await listInvestmentMoves(p.ctx, { walletId: p.checking, from: "2026-12-01", to: "2026-12-31" })).map((m) => m.id),
    });
    expect(await statement()).toEqual({ ledger: [id], moves: [] });
    await deleteRecurring(p.ctx, p.recurringId);
    expect(await statement()).toEqual({ ledger: [], moves: [id] });
  });

  it("parado, não cobra os meses em pausa; com data para acabar, termina", async () => {
    const p = await saver({ endDate: "2027-02-28" });
    await setRecurringPaused(p.ctx, p.recurringId, true);
    expect(await p.pending()).toEqual([]);
    await setRecurringPaused(p.at("2027-02-01"), p.recurringId, false);
    expect((await listPending(p.at("2027-04-20"), "2027-04-30")).map((e) => e.date)).toEqual(["2027-02-10"]);
  });

  it("tem o nome do investimento e muda junto com ele", async () => {
    const p = await saver({ description: "outro nome" });
    await p.confirm();
    await saveInvestment(p.ctx, p.investmentId, { ...CDB, name: "Reserva no CDB" });
    expect((await listRecurring(p.ctx))[0].description).toBe("Reserva no CDB");
    expect(await searchTransactions(p.ctx, "reserva")).toMatchObject([{ kind: "investment", description: "Reserva no CDB", status: "done" }]);
    expect((await searchTransactions(p.ctx, "s")).map((e) => e.date)).toEqual(["2026-12-10", "2026-12-01"]);
  });

  it("recusa cartão, investimento que não existe e trocar de tipo", async () => {
    const p = await saver();
    const card = await p.card();
    await expect(createRecurring(p.ctx, { ...p.input, walletId: card })).rejects.toThrow("não um cartão");
    await expect(createRecurring(p.ctx, { ...p.input, investmentId: null })).rejects.toThrow("Escolha um investimento");
    await expect(createRecurring(p.ctx, { ...p.input, endDate: "2026-12-01" })).rejects.toThrow("próxima aplicação");
    await expect(updateRecurring(p.ctx, p.recurringId, { ...p.input, kind: "expense" })).rejects.toThrow("não vira gasto");

    // Num gasto, o investimento que vier junto é ignorado.
    const rent = await createRecurring(p.ctx, { ...p.input, kind: "expense", description: "Aluguel" });
    expect((await listRecurring(p.ctx)).find((r) => r.id === rent)).toMatchObject({ description: "Aluguel", investmentId: null, method: "pix" });
    await expect(updateRecurring(p.ctx, rent, p.input)).rejects.toThrow("não vira gasto");
    await expect(removeWallet(p.ctx, p.checking)).rejects.toThrow("Há fixos nesta conta");
  });

  it("mudar o valor ou o investimento vale do próximo em diante", async () => {
    const p = await saver();
    await p.confirm();
    const other = await saveInvestment(p.ctx, null, { ...CDB, name: "Tesouro" });
    await updateRecurring(p.ctx, p.recurringId, { ...p.input, nextDate: "2027-01-10", amount: 15_000, investmentId: other });
    expect(await p.invested()).toBe(12_000);
    await p.confirm("2027-01-10");
    expect([await p.invested(), await p.invested(other)]).toEqual([12_000, 15_000]);

    // O fixo agora aplica no Tesouro. Sem ele, o fixo acaba, e o que já estava no CDB fica.
    await deleteInvestment(p.ctx, other);
    expect(await listRecurring(p.ctx)).toEqual([]);
    expect(await p.invested()).toBe(12_000);
    expect(await p.balance(p.checking)).toBe(288_000);
  });

  it("excluir o fixo deixa o que foi aplicado; excluir a aplicação não a traz de volta como pendente", async () => {
    const p = await saver();
    await p.confirm();
    await p.confirm("2027-01-10");
    const [january] = (await listInvestments(p.ctx)).positions[0].entries;
    await deleteInvestmentEntry(p.ctx, january.id);
    expect((await listRecurring(p.ctx))[0].nextDate).toBe("2027-02-10");
    expect(await p.balance(p.checking)).toBe(288_000);

    await deleteRecurring(p.ctx, p.recurringId);
    expect(await listRecurring(p.ctx)).toEqual([]);
    expect([await p.invested(), await p.balance(p.checking), await savedInMonth(p.ctx, "2026-12")]).toEqual([12_000, 288_000, 12_000]);
  });

  it("recomeçar do zero leva junto o fixo e o que ele aplicou", async () => {
    const p = await saver();
    await p.confirm();
    await resetData(p.ctx);
    expect(await listRecurring(p.ctx)).toEqual([]);
    expect((await listInvestments(p.ctx)).positions).toEqual([]);
    expect((await listWallets(p.ctx)).map((w) => w.balance)).toEqual([0, 0]);
  });
});
