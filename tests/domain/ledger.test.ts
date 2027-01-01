import { describe, expect, it } from "vitest";
import { buildInstallments, invoiceMonthFor, invoicePeriod, invoiceStatus } from "@/domain/cards";
import { addMonths } from "@/domain/dates";
import { goalAdvice, planGoal } from "@/domain/goals";
import { buildLedger, isVariable, tally, tallyBy, type LedgerDeposit, type LedgerRecurring, type LedgerTransaction } from "@/domain/ledger";
import { allocateMonth, cumulativeSpending, isWholeMonth, monthOutlook, monthParts, usualSpending } from "@/domain/outlook";
import type { Frequency } from "@/domain/recurrence";
import { METHODS } from "@/domain/types";

const card = { closingDay: 28, dueDay: 5 };

const tx = (over: Partial<LedgerTransaction> & { id: string }): LedgerTransaction => ({
  kind: "expense", description: "Compra", amount: 1000, date: "2026-12-10", walletId: "conta", categoryId: "mercado",
  method: "pix", paid: true, recurringId: null, occurrenceDate: null, installment: null, invoiceMonth: null, ...over,
});
const rule = (over: Partial<LedgerRecurring> & { id: string }): LedgerRecurring => ({
  kind: "expense", description: "Fixo", amount: 5000, walletId: "conta", categoryId: "contas", method: "pix",
  paused: false, frequency: "monthly", startDate: "2026-01-15", endDate: null, ...over,
});
const ledger = (transactions: LedgerTransaction[], recurring: LedgerRecurring[] = [], settled: string[] = [], deposits: LedgerDeposit[] = []) =>
  buildLedger({
    from: "2026-12-01", to: "2026-12-31", today: "2026-12-25", transactions, deposits, recurring,
    settled: new Set(settled), cards: new Map([["cartao", card]]),
  });

describe("faturas", () => {
  it("fechamento dia 28 e vencimento dia 5 caem no mês seguinte", () => {
    expect(invoiceMonthFor("2026-12-27", card)).toBe("2027-01");
    expect(invoiceMonthFor("2026-12-28", card)).toBe("2027-02");
    expect(invoicePeriod("2027-01", card)).toEqual({ month: "2027-01", opensOn: "2026-11-28", closesOn: "2026-12-28", dueOn: "2027-01-05" });
  });

  it("fechamento e vencimento no mesmo mês", () => {
    const same = { closingDay: 3, dueDay: 10 };
    expect(invoiceMonthFor("2026-12-02", same)).toBe("2026-12");
    expect(invoiceMonthFor("2026-12-03", same)).toBe("2027-01");
  });

  it("toda data cai dentro do período da própria fatura", () => {
    for (const cycle of [card, { closingDay: 31, dueDay: 8 }, { closingDay: 1, dueDay: 10 }, { closingDay: 15, dueDay: 15 }]) {
      for (let i = 0; i < 800; i++) {
        const date = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
        const period = invoicePeriod(invoiceMonthFor(date, cycle), cycle);
        expect(date >= period.opensOn && date < period.closesOn, `${date} em ${JSON.stringify(period)}`).toBe(true);
        expect(period.dueOn >= period.closesOn).toBe(true);
      }
    }
  });

  it("diz em que pé a fatura está", () => {
    const period = invoicePeriod("2027-01", card);
    const at = (today: string, total: number, paid: number) => invoiceStatus({ period, total, paid, today });
    expect(at("2026-11-20", 100, 0)).toBe("future");
    expect(at("2026-12-25", 100, 0)).toBe("open");
    expect(at("2026-12-28", 100, 0)).toBe("closed");
    expect(at("2027-01-06", 100, 40)).toBe("overdue");
    expect(at("2027-01-06", 100, 100)).toBe("paid");
    expect(at("2026-12-30", 0, 0)).toBe("empty");
  });

  it("parcela sem perder centavo e uma por fatura", () => {
    const parts = buildInstallments({ total: 10000, count: 3, firstDate: "2026-12-31", card });
    expect(parts.map((p) => p.amount)).toEqual([3334, 3333, 3333]);
    expect(parts.map((p) => p.date)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(parts.map((p) => p.invoiceMonth)).toEqual(["2027-02", "2027-03", "2027-04"]);
  });
});

describe("livro-caixa", () => {
  it("junta o que aconteceu com o que ainda vence", () => {
    const entries = ledger(
      [
        tx({ id: "luz", amount: 20000, recurringId: "luz", occurrenceDate: "2026-12-10", date: "2026-12-11" }),
        tx({ id: "boleto", amount: 7000, paid: false, date: "2026-12-20" }),
        tx({ id: "compra", amount: 3000, walletId: "cartao", method: "credit", paid: false, date: "2026-12-05" }),
        tx({ id: "parcela", amount: 1500, walletId: "cartao", method: "credit", date: "2026-12-30", installment: { groupId: "g", number: 2, count: 3 } }),
        tx({ id: "fora", date: "2026-11-30" }),
      ],
      [rule({ id: "luz", startDate: "2026-01-10" }), rule({ id: "tv", amount: 4000, startDate: "2026-01-28" }), rule({ id: "pausado", paused: true })],
      ["luz:2026-12-10"],
    );
    expect(tally(entries, "expense")).toEqual({ done: 23000, pending: 12500, total: 35500, count: 5 });
    expect(entries.find((e) => e.recurringId === "tv")).toMatchObject({ key: "tv:2026-12-28", status: "pending", transactionId: null });
  });

  it("todo recorte soma o mesmo total, em mil livros sorteados", () => {
    let seed = 42;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let round = 0; round < 1000; round++) {
      const transactions = Array.from({ length: random(25) }, (_, i) =>
        tx({
          id: `t${i}`, kind: random(4) === 0 ? "income" : "expense", amount: 1 + random(500000),
          date: `2026-12-${String(1 + random(31)).padStart(2, "0")}`, walletId: ["conta", "cartao", "dinheiro"][random(3)],
          categoryId: [null, "mercado", "lazer", "contas"][random(4)], method: METHODS[random(METHODS.length)], paid: random(2) === 0,
        }));
      const recurring = Array.from({ length: random(6) }, (_, i) =>
        rule({ id: `r${i}`, amount: 1 + random(90000), categoryId: [null, "lazer", "contas"][random(3)], startDate: `2026-0${1 + random(9)}-${String(1 + random(28)).padStart(2, "0")}`, frequency: (["weekly", "monthly", "quarterly"] as const)[random(3)] }));
      const entries = ledger(transactions, recurring);
      const whole = tally(entries, "expense");
      expect(whole.done + whole.pending).toBe(whole.total);
      for (const cut of [(e: (typeof entries)[0]) => e.categoryId, (e: (typeof entries)[0]) => e.method, (e: (typeof entries)[0]) => e.walletId, (e: (typeof entries)[0]) => e.date]) {
        const parts = tallyBy<string | null>(entries, "expense", cut);
        expect(parts.reduce((t, p) => t + p.total, 0)).toBe(whole.total);
        expect(parts.reduce((t, p) => t + p.done, 0)).toBe(whole.done);
        expect(parts.reduce((t, p) => t + p.count, 0)).toBe(whole.count);
      }
      const outlook = monthOutlook({ month: "2026-12", today: "2026-12-25", entries, history: [], limit: null, saved: random(10000) });
      expect(outlook.spent + outlook.upcoming + outlook.saved + outlook.free).toBe(outlook.base);
      const parts = monthParts(outlook);
      expect(parts.spent + parts.upcoming + parts.saved + parts.free).toBeCloseTo(1, 9);
    }
  });
});

describe("previsão do mês", () => {
  const entries = ledger(
    [
      tx({ id: "sal", kind: "income", amount: 300000, categoryId: "salario", date: "2026-12-05" }),
      tx({ id: "a", amount: 50000 }),
      tx({ id: "b", amount: 25000, date: "2026-12-22" }),
      tx({ id: "p", amount: 30000, installment: { groupId: "g", number: 1, count: 2 } }),
    ],
    [rule({ id: "net", amount: 10000, startDate: "2026-01-28" })],
  );

  it("mostra quanto sobra e quanto dá para gastar por dia, contando hoje", () => {
    const o = monthOutlook({ month: "2026-12", today: "2026-12-25", entries, history: [], limit: null, saved: 15000 });
    expect(o).toMatchObject({ base: 300000, spent: 105000, upcoming: 10000, saved: 15000, free: 170000, daysLeft: 7, perDay: 24285 });
    // 75.000 em gastos do dia a dia ÷ 25 dias = 3.000 por dia, por mais 6 dias.
    expect(o.pace).toBe(3000);
    expect(o.projected).toBe(115000 + 18000);
  });

  it("usa o teto quando a pessoa define um", () => {
    const o = monthOutlook({ month: "2026-12", today: "2026-12-25", entries, history: [], limit: 100000, saved: 0 });
    expect(o).toMatchObject({ base: 100000, baseSource: "limit", free: -15000, perDay: 0 });
    expect(monthParts(o).over).toBe(true);
  });

  it("o que não tem destino desconta os limites, os outros gastos e o que foi guardado", () => {
    const o = monthOutlook({ month: "2026-12", today: "2026-12-25", entries, history: [], limit: null, saved: 15000 });
    // Mercado gastou 105.000; a conta de 10.000 a pagar não tem limite.
    expect(allocateMonth(o, [{ budget: 120000, spent: 105000 }])).toEqual({ planned: 120000, outside: 10000, saved: 15000, left: 155000 });
    // O que passou do limite também sai do que sobra.
    expect(allocateMonth(o, [{ budget: 100000, spent: 105000 }])).toEqual({ planned: 100000, outside: 15000, saved: 15000, left: 170000 });
    expect(allocateMonth(o, []).left).toBe(o.free);
    expect(allocateMonth(o, [{ budget: 400000, spent: 105000 }]).left).toBe(-125000);
  });

  it("o investimento fixo espera em a pagar e, confirmado, passa para o guardado sem mudar o que está livre", () => {
    const salary = tx({ id: "sal", kind: "income", amount: 300000, categoryId: "salario", date: "2026-12-05" });
    const cdb = rule({ id: "cdb", kind: "investment", description: "CDB", amount: 20000, categoryId: null, startDate: "2026-01-20" });
    const deposit = { id: "d", description: "CDB", amount: 20000, date: "2026-12-21", walletId: "conta", recurringId: "cdb", occurrenceDate: "2026-12-20" };
    const month = (entries: ReturnType<typeof ledger>, saved: number) => monthOutlook({ month: "2026-12", today: "2026-12-25", entries, history: [], limit: null, saved });

    const waiting = month(ledger([salary], [cdb]), 0);
    expect(waiting).toMatchObject({ spent: 0, upcoming: 20000, investing: 20000, saved: 0, free: 280000, projectedFree: 280000 });
    expect(allocateMonth(waiting, [])).toEqual({ planned: 0, outside: 0, saved: 0, left: 280000 });

    const entries = ledger([salary], [cdb], ["cdb:2026-12-20"], [deposit]);
    expect(entries.map((e) => [e.description, e.kind, e.status, e.transactionId, e.depositId])).toEqual([["CDB", "investment", "done", null, "d"], ["Compra", "income", "done", "sal", null]]);
    const done = month(entries, 20000);
    expect(done).toMatchObject({ spent: 0, upcoming: 0, investing: 0, saved: 20000, free: 280000, projectedFree: 280000 });
    expect(allocateMonth(done, [])).toEqual({ planned: 0, outside: 0, saved: 20000, left: 280000 });
    expect(tally(entries, "expense").total).toBe(0);
    expect(cumulativeSpending(entries, "2026-12", "2026-12-25").at(-1)).toBe(0);
  });

  it("mistura o ritmo com o histórico conforme o mês anda", () => {
    const november = buildLedger({
      from: "2026-11-01", to: "2026-11-30", today: "2026-12-02", recurring: [], settled: new Set(), cards: new Map(),
      transactions: [tx({ id: "n", amount: 60000, date: "2026-11-10" })],
    });
    const o = monthOutlook({ month: "2026-12", today: "2026-12-01", entries: [], history: november, limit: 100000, saved: 0 });
    // Dia 1 quase não informa: o ritmo fica perto dos R$ 20 por dia de novembro.
    expect(o.pace).toBe(Math.round(2000 * (30 / 31)));
    expect(entries.filter(isVariable).map((e) => e.key).sort()).toEqual(["a", "b"]);
  });

  it("mês passado e mês futuro também fazem sentido", () => {
    expect(monthOutlook({ month: "2026-11", today: "2026-12-25", entries: [], history: [], limit: 1000, saved: 0 })).toMatchObject({ daysLeft: 0, perDay: 0, elapsed: 1 });
    expect(monthOutlook({ month: "2027-01", today: "2026-12-25", entries: [], history: [], limit: 3100, saved: 0 })).toMatchObject({ daysLeft: 31, perDay: 100, elapsed: 0 });
  });

  it("acumula o gasto dia a dia", () => {
    const series = cumulativeSpending(entries, "2026-12", "2026-12-25");
    expect(series).toHaveLength(25);
    expect(series[8]).toBe(0);
    expect(series[9]).toBe(80000);
    expect(series[24]).toBe(105000);
  });
});

describe("os primeiros meses de uso", () => {
  it("só o mês anotado por inteiro serve de base para as médias", () => {
    const whole = (since: string | null) => ["2026-09", "2026-10", "2026-11"].filter((month) => isWholeMonth(month, since));
    expect(whole("2026-09-03")).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(whole("2026-09-04")).toEqual(["2026-10", "2026-11"]);
    expect(whole("2026-10-29")).toEqual(["2026-11"]);
    expect(whole("2026-12-02")).toEqual([]);
    for (const since of ["2025-03-20", null]) expect(whole(since), String(since)).toHaveLength(3);
  });

  it("no mês em que a pessoa começou, o ritmo conta do primeiro dia anotado", () => {
    const from = (since?: string | null) => monthOutlook({
      month: "2026-12", today: "2026-12-25", entries: ledger([tx({ id: "a", amount: 10_000, date: "2026-12-21" })]), history: [], since, limit: 100_000, saved: 0,
    });
    // Do dia 21 ao 25 são cinco dias, e faltam seis para o mês acabar.
    expect(from("2026-12-21")).toMatchObject({ pace: 2_000, projected: 22_000, elapsed: 25 / 31 });
    for (const since of ["2026-12-01", "2026-11-28", null, undefined]) expect(from(since).pace, String(since)).toBe(400);
    // A primeira compra pode ter sido anotada com a data de amanhã.
    expect(from("2026-12-26").pace).toBe(10_000);
  });
});

describe("quanto cada categoria costuma custar", () => {
  const spring = (...transactions: LedgerTransaction[]) =>
    buildLedger({ from: "2026-09-01", to: "2026-11-30", today: "2026-12-25", transactions, recurring: [], settled: new Set(), cards: new Map() });
  /** Uma cobrança de um fixo: "fixo:data" serve de id. */
  const bill = (recurringId: string, date: string, amount: number, categoryId = "contas") => tx({ id: `${recurringId}:${date}`, date, amount, categoryId, recurringId, occurrenceDate: date });
  const usual = (transactions: LedgerTransaction[], fixed: Record<string, Frequency> = {}) => Object.fromEntries(usualSpending(spring(...transactions), new Map(Object.entries(fixed))));

  it("o dia a dia é a média dos meses, inclusive o que só apareceu uma vez", () => {
    const market = [["2026-09-12", 78000], ["2026-10-12", 80000], ["2026-11-12", 82000]].map(([date, amount]) => tx({ id: `m${date}`, date: String(date), amount: Number(amount) }));
    expect(usual([...market, tx({ id: "c", date: "2026-11-22", amount: 9000, categoryId: "lazer" })])).toEqual({ mercado: 80000, lazer: 3000 });
  });

  it("a conta que começou no mês passado vale inteira", () => {
    const rent = ["2026-09-10", "2026-10-10", "2026-11-10"].map((date) => bill("aluguel", date, 120000, "moradia"));
    expect(usual([...rent, bill("academia", "2026-11-12", 9000, "saude")], { aluguel: "monthly", academia: "monthly" })).toEqual({ moradia: 120000, saude: 9000 });
  });

  it("a frequência diz quanto o fixo pesa no mês", () => {
    const weekly = ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].map((date) => bill("faxina", date, 10000, "casa"));
    expect(usual(weekly, { faxina: "weekly" })).toEqual({ casa: 43333 });
  });

  it("a conta que não vem todo mês fica de fora: ela só pesa no mês dela", () => {
    const films = ["2026-09-08", "2026-10-08", "2026-11-08"].map((date) => bill("filmes", date, 4000, "assinaturas"));
    const rare = [bill("antivirus", "2026-11-20", 24000, "assinaturas"), bill("seguro", "2026-10-15", 90000, "transporte"), bill("agua", "2026-09-10", 9000)];
    expect(usual([...films, ...rare], { filmes: "monthly", antivirus: "yearly", seguro: "semiannual", agua: "bimonthly" })).toEqual({ assinaturas: 4000 });
  });

  it("a conta que muda de valor fica com a média do que veio, somada ao resto da categoria", () => {
    const light = [bill("luz", "2026-09-15", 13000), bill("luz", "2026-10-15", 15000), bill("luz", "2026-11-15", 14000)];
    expect(usual([...light, tx({ id: "gas", date: "2026-10-03", amount: 12000, categoryId: "contas" })], { luz: "monthly" })).toEqual({ contas: 18000 });
  });

  it("o fixo que terminou não soma com o que entrou no lugar", () => {
    const school = [bill("antigo", "2026-09-08", 30000, "educacao"), bill("novo", "2026-11-08", 25000, "educacao")];
    expect(usual(school, { novo: "monthly" })).toEqual({ educacao: 25000 });
  });

  it("receita não entra e quem está começando não tem costume", () => {
    expect(usual([tx({ id: "sal", kind: "income", amount: 380000, date: "2026-11-05", categoryId: "salario" })])).toEqual({});
    expect(usual([])).toEqual({});
  });
});

describe("metas", () => {
  it("diz quanto guardar por mês e quando chega", () => {
    const plan = planGoal({ target: 120000, deadline: "2027-05-31", today: "2026-12-25", entries: [{ amount: 10000, date: "2026-11-10" }, { amount: 10000, date: "2026-12-10" }] });
    expect(plan).toMatchObject({ saved: 20000, remaining: 100000, monthsLeft: 6, perMonth: 16667, pace: 10000, expectedMonth: "2027-10", late: true, done: false });
  });
  it("reconhece meta batida, vencida e sem prazo", () => {
    expect(planGoal({ target: 100, deadline: null, today: "2026-12-25", entries: [{ amount: 100, date: "2026-12-01" }] })).toMatchObject({ done: true, perMonth: null, progress: 1 });
    expect(planGoal({ target: 100, deadline: "2026-10-01", today: "2026-12-25", entries: [] })).toMatchObject({ late: true, monthsLeft: 0, perMonth: 100 });
    expect(planGoal({ target: 100, deadline: null, today: "2026-12-25", entries: [] })).toMatchObject({ expectedMonth: null, late: false });
  });

  // Guardou R$ 200 em agosto e faltam R$ 2.200. Pela média até aqui, levaria anos.
  const goal = { target: 240_000, today: "2026-12-25", entries: [{ amount: 20_000, date: "2026-08-10" }] };
  const monthly = (amount: number, count: number) => ({ perMonth: amount, uneven: false, coming: Array.from({ length: count }, (_, i) => ({ amount, date: addMonths("2027-01-10", i) })) });
  const advice = (deadline: string | null, fixed?: ReturnType<typeof monthly>, over = {}) => {
    const input = { ...goal, deadline, fixed, ...over };
    return goalAdvice(planGoal(input), deadline, input.today).replaceAll("\u00a0", " ");
  };

  it("com investimento fixo, vale o que está marcado, e não a média do passado", () => {
    expect(planGoal({ ...goal, deadline: "2027-12-31" })).toMatchObject({ pace: 4_000, fixed: null, expectedMonth: "2031-07", late: true });
    expect(planGoal({ ...goal, deadline: "2027-12-31", fixed: monthly(20_000, 600) })).toMatchObject({ fixed: 20_000, expectedMonth: "2027-11", late: false });
    // O último depósito pode passar do que falta, mas nunca ficar devendo um centavo.
    expect(planGoal({ ...goal, target: 240_001, deadline: null, fixed: monthly(20_000, 600) }).expectedMonth).toBe("2027-12");
    // Se ele acaba antes de completar, não basta: volta a valer o ritmo.
    expect(planGoal({ ...goal, deadline: "2027-12-31", fixed: monthly(20_000, 10) })).toMatchObject({ fixed: null, expectedMonth: "2031-07" });
    // O que venceu e ainda espera a confirmação fecha a meta agora, não no mês que passou.
    expect(planGoal({ ...goal, deadline: null, fixed: { ...monthly(0, 0), coming: [{ amount: 220_000, date: "2026-11-28" }] } }).expectedMonth).toBe("2026-12");
    expect(planGoal({ ...goal, target: 20_000, deadline: null, fixed: monthly(20_000, 600) })).toMatchObject({ done: true, fixed: null, expectedMonth: null });
  });

  it("diz em uma frase o que fazer para chegar lá", () => {
    const fixed = monthly(20_000, 600);
    expect(advice("2027-12-31", fixed)).toBe("Com R$ 200,00 por mês de investimento fixo, fecha até novembro de 2027, dentro do prazo.");
    expect(advice("2027-06-30", fixed)).toBe("Guarde R$ 314,29 por mês para chegar em junho de 2027. Com R$ 200,00 por mês de investimento fixo, só em novembro de 2027.");
    expect(advice(null, fixed)).toBe("Faltam R$ 2.200,00. Com R$ 200,00 por mês de investimento fixo, fecha até novembro de 2027.");

    expect(advice("2027-12-31")).toBe("Guarde R$ 169,24 por mês para chegar em dezembro de 2027. No ritmo de até agora, R$ 40,00 por mês, só em julho de 2031.");
    expect(advice("2031-12-31")).toBe("Guarde R$ 36,07 por mês para chegar em dezembro de 2031. Você está no ritmo.");
    expect(advice("2027-12-31", undefined, { entries: [] })).toBe("Guarde R$ 184,62 por mês para chegar em dezembro de 2027.");
    expect(advice(null)).toBe("Faltam R$ 2.200,00. Guardando R$ 40,00 por mês, como até agora, fecha em julho de 2031.");
    expect(advice(null, undefined, { entries: [] })).toBe("Faltam R$ 2.400,00.");
    expect(advice("2026-11-30", fixed)).toBe("O prazo era 30/11/2026. Ainda faltam R$ 2.200,00.");
    expect(advice(null, fixed, { target: 15_000 })).toBe("Meta cumprida, com R$ 50,00 de sobra.");
  });

  it("não promete um valor por mês quando o investimento fixo não vem todo mês", () => {
    const yearly = { perMonth: 10_000, uneven: true, coming: ["2027-01-10", "2028-01-10"].map((date) => ({ amount: 120_000, date })) };
    expect(advice("2028-12-31", yearly)).toBe("Com seus investimentos fixos, fecha até janeiro de 2028, dentro do prazo.");
    expect(advice("2027-06-30", yearly)).toBe("Guarde R$ 314,29 por mês para chegar em junho de 2027. Com seus investimentos fixos, só em janeiro de 2028.");
    expect(advice(null, yearly)).toBe("Faltam R$ 2.200,00. Com seus investimentos fixos, fecha até janeiro de 2028.");
  });
});
