import { describe, expect, it } from "vitest";
import { buildInsights, categoryShifts, findPriceChanges } from "@/domain/insights";
import { monthOutlook } from "@/domain/outlook";
import { passwordProblem } from "@/domain/password";
import type { LedgerEntry } from "@/domain/types";

const today = "2026-12-15";
const entry = (over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  key: Math.random().toString(36), transactionId: "t", depositId: null, kind: "expense", description: "Compra", amount: 10_000, date: "2026-12-10",
  walletId: "conta", categoryId: "mercado", method: "pix", status: "done", recurringId: null, occurrenceDate: null, installment: null,
  onCard: false, invoiceMonth: null, notes: null, ...over,
});
const categories = new Map([["mercado", { name: "Mercado", budget: 50_000 }], ["lazer", { name: "Lazer", budget: null }]]);
const insights = (entries: LedgerEntry[], over: Partial<Parameters<typeof buildInsights>[0]> = {}) =>
  buildInsights({
    today, entries, history: [], upcoming: [], categories, invoices: [], priceChanges: [],
    outlook: monthOutlook({ month: "2026-12", today, entries, history: [], limit: 300_000, saved: 0 }), ...over,
  });

describe("avisos do painel", () => {
  it("limite da categoria: quieto até 80%, atento depois, alerta ao passar", () => {
    const ids = (amount: number) => insights([entry({ amount })]).map((i) => i.id).filter((id) => id.startsWith("budget"));
    expect(ids(39_999)).toEqual([]);
    expect(ids(40_000)).toEqual(["budget-near:mercado"]);
    expect(ids(50_000)).toEqual(["budget-near:mercado"]);
    expect(ids(50_001)).toEqual(["budget-over:mercado"]);
  });

  it("conta vencida alerta; compra no cartão ainda não faturada não", () => {
    expect(insights([entry({ status: "pending", date: "2026-12-14" })])[0]).toMatchObject({ id: "overdue", tone: "alert" });
    expect(insights([entry({ status: "pending", date: "2026-12-14", onCard: true })]).some((i) => i.id === "overdue")).toBe(false);
  });

  it("cita até três contas, da mais antiga para a mais nova, e diz quantas faltaram", () => {
    const names = ["Água", "Luz", "Gás", "Internet", "Aluguel"];
    const pending = names.map((description, i) => entry({ status: "pending", date: `2026-12-0${i + 1}`, description })).reverse();
    const detail = (count: number) => insights(pending.slice(-count)).find((i) => i.id === "overdue")?.detail;
    expect(detail(3)).toBe("Água, Luz e Gás. Se já pagou, é só confirmar.");
    expect(detail(4)).toBe("Água, Luz, Gás e 1 outra. Se já pagou, é só confirmar.");
    expect(detail(5)).toBe("Água, Luz, Gás e 2 outras. Se já pagou, é só confirmar.");
    const upcoming = names.map((description) => entry({ status: "pending", date: "2026-12-16", description }));
    expect(insights([], { upcoming }).find((i) => i.id === "soon")?.detail).toBe("Água (amanhã), Luz (amanhã), Gás (amanhã) e 2 outras.");
  });

  it("o fechamento da fatura diz em que dia vence a próxima", () => {
    const invoice = { walletId: "roxo", card: "Roxo", closesOn: "2026-12-17", nextDueOn: "2027-02-05", status: "open", dueOn: "2027-01-05", left: 10_000 };
    expect(insights([], { invoices: [invoice] }).find((i) => i.id === "closing:roxo")?.detail).toBe("Compras a partir do fechamento só vencem em 05/02.");
  });

  it("o que é urgente vem primeiro e boa notícia não aparece junto de alerta", () => {
    const list = insights([entry({ amount: 60_000 }), entry({ status: "pending", date: "2026-12-14" })], {
      upcoming: [entry({ status: "pending", date: "2026-12-17", description: "Internet" })],
    });
    expect(list.map((i) => i.tone)).toEqual(["alert", "alert", "watch"]);
  });

  it("compara o mês pela metade com a mesma altura dos anteriores", () => {
    const history = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [entry({ date: `${m}-05`, amount: 20_000 }), entry({ date: `${m}-28`, amount: 70_000 })]);
    expect(categoryShifts({ entries: [entry({ date: "2026-12-05", amount: 20_000 })], history, today })).toEqual([{ categoryId: "mercado", current: 20_000, usual: 20_000, change: 0 }]);
  });

  it("fixo e parcela que começaram no mês passado não viram gasto acima do normal", () => {
    const market = (month: string) => entry({ date: `${month}-10` });
    const full = (month: string) => [
      market(month), entry({ date: `${month}-05`, amount: 25_000, categoryId: "educacao", recurringId: "curso" }),
      entry({ date: `${month}-09`, amount: 30_000, categoryId: "compras", installment: { groupId: "geladeira", number: 1, count: 10 } }),
    ];
    expect(categoryShifts({ entries: full("2026-12"), history: [market("2026-09"), market("2026-10"), ...full("2026-11")], today })).toEqual([
      { categoryId: "mercado", current: 10_000, usual: 10_000, change: 0 },
    ]);
  });

  it("o aviso de fora do normal diz com o que comparou", () => {
    const history = ["2026-10", "2026-11"].map((month) => entry({ date: `${month}-10`, amount: 20_000, categoryId: "lazer" }));
    const shift = (amount: number) => {
      const found = insights([entry({ amount, categoryId: "lazer" })], { history }).find((i) => i.id === "shift");
      return found && [found.tone, found.title, found.detail].map((text) => text.replaceAll("\u00a0", " "));
    };
    expect(shift(30_000)).toEqual([
      "watch", "Lazer: R$ 100,00 acima do seu normal", "Até hoje foram R$ 300,00, sem contar fixos e parcelas. Nesta altura do mês, costumam ser R$ 200,00.",
    ]);
    expect(shift(10_000)?.slice(0, 2)).toEqual(["good", "Lazer: R$ 100,00 abaixo do seu normal"]);
    expect(shift(22_000)).toBeUndefined();
  });

  it("sem meses anteriores não inventa comparação", () => {
    expect(categoryShifts({ entries: [entry()], history: [], today })).toEqual([]);
  });
});

describe("mudança de preço dos fixos", () => {
  const row = (date: string, amount: number, frequency: "monthly" | "yearly" | "weekly" = "monthly") => ({ recurringId: "r", description: "Fixo", date, amount, frequency });
  const changes = (...rows: Array<ReturnType<typeof row>>) => findPriceChanges(rows, "2026-12");

  it("preço que era sempre igual e subiu", () => {
    expect(changes(row("2026-12-10", 4_490), row("2026-10-10", 3_990), row("2026-11-10", 3_990))).toEqual([
      { recurringId: "r", description: "Fixo", before: 3_990, after: 4_490, steady: true, yearly: 6_000 },
    ]);
  });
  it("conta que varia só avisa quando foge da média, e sem projetar para o ano", () => {
    expect(changes(row("2026-09-10", 14_000), row("2026-10-10", 16_000), row("2026-11-10", 15_000), row("2026-12-10", 16_500))).toEqual([]);
    expect(changes(row("2026-09-10", 14_000), row("2026-10-10", 16_000), row("2026-11-10", 15_000), row("2026-12-10", 21_000))).toMatchObject([{ before: 15_000, after: 21_000, steady: false }]);
  });
  it("o aumento avisa uma vez só", () => {
    expect(changes(row("2026-09-10", 3_990), row("2026-10-10", 3_990), row("2026-11-10", 4_490), row("2026-12-10", 4_490))).toEqual([]);
  });
  it("primeira cobrança não tem com o que comparar", () => {
    expect(changes(row("2026-12-10", 4_490))).toEqual([]);
  });
});

describe("senha", () => {
  it.each([
    ["curta", "abc123"],
    ["só um caractere", "aaaaaaaaaaaa"],
    ["sequência", "1234567890"],
    ["muito comum", "senha12345"],
  ])("recusa %s", (_, password) => expect(passwordProblem(password)).not.toBeNull());
  it("recusa a que repete o e-mail", () => expect(passwordProblem("marina.lopes", "marina.lopes@exemplo.com")).not.toBeNull());
  it("aceita uma frase", () => expect(passwordProblem("peixe fora da agua 88", "marina@exemplo.com")).toBeNull());
});
