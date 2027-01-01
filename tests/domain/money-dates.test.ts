import { describe, expect, it } from "vitest";
import { addDays, addMonths, dateIn, daysInMonth, diffDays, diffMonths, isIsoDate, isMonthKey, relativeDay, shiftMonth, todayIn } from "@/domain/dates";
import { businessDaysBetween, easter, isBusinessDay } from "@/domain/holidays";
import { formatCompact, formatMoney, parseMoney, splitCents, sum } from "@/domain/money";
import { describeSchedule, FREQUENCIES, isEveryMonth, monthlyAmount, nextOccurrence, occurrencesBetween, yearAhead, yearlyAmount, type RecurrenceRule } from "@/domain/recurrence";

const plain = (text: string) => text.replace(/\u00a0/g, " ");

describe("dinheiro", () => {
  it.each([
    ["1.234,56", 123456], ["1234,56", 123456], ["1234.56", 123456], ["1,234.56", 123456],
    ["45", 4500], ["45,9", 4590], ["R$ 45,90", 4590], ["1.234", 123400], ["12.5", 1250],
    ["0,05", 5], [",50", 50], ["-32,10", -3210], ["−32,10", -3210], ["1.234.567,89", 123456789],
  ])("lê %s", (text, cents) => expect(parseMoney(text)).toBe(cents));

  it.each(["", "abc", "12,345,6", "1,2,3", "R$", "1.2.3,456", "9999999999999"])("recusa %s", (text) =>
    expect(parseMoney(text)).toBeNull());

  it("mostra negativos, sinal e valores curtos", () => {
    expect(plain(formatMoney(-123456))).toBe("−R$ 1.234,56");
    expect(plain(formatMoney(5000, { sign: true }))).toBe("+R$ 50,00");
    expect(formatCompact(95000)).toBe("950");
    expect(formatCompact(123456)).toBe("1,2 mil");
  });

  it("divide sem perder centavos", () => {
    expect(splitCents(10000, 3)).toEqual([3334, 3333, 3333]);
    for (const [total, parts] of [[1, 3], [99999, 7], [240000, 10], [-1000, 3]]) {
      expect(sum(splitCents(total, parts))).toBe(total);
    }
  });
});

describe("datas", () => {
  it("valida datas de verdade", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("25/12/2026")).toBe(false);
    // Quem digita só "26" no ano acaba no ano 26.
    expect(isIsoDate("0026-12-25")).toBe(false);
    expect(["1990-01", "2100-12"].every(isMonthKey)).toBe(true);
    expect(["0001-01", "1989-12", "2101-01", "2026-13", "2026-00", "9999-99"].some(isMonthKey)).toBe(false);
  });

  it("soma meses sem escorregar de dia", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 13)).toBe("2028-01");
    expect(diffMonths("2025-11", "2026-02")).toBe(3);
    expect(dateIn("2028-02", 31)).toBe("2028-02-29");
    expect(daysInMonth("2026-04")).toBe(30);
    expect(diffDays("2026-12-25", addDays("2026-12-25", 400))).toBe(400);
  });

  it("usa o dia de quem está no Brasil, não o do servidor", () => {
    const lateNight = new Date("2027-01-01T01:30:00Z");
    expect(todayIn("America/Sao_Paulo", lateNight)).toBe("2026-12-31");
    expect(todayIn("UTC", lateNight)).toBe("2027-01-01");
  });

  it("fala de dias como gente", () => {
    expect(relativeDay("2026-12-26", "2026-12-25")).toBe("amanhã");
    expect(relativeDay("2026-12-28", "2026-12-25")).toBe("segunda, 28 de dezembro");
    expect(relativeDay("2027-01-05", "2026-12-25")).toBe("terça, 5 de janeiro de 2027");
  });
});

describe("feriados", () => {
  it("acerta a Páscoa e os feriados móveis", () => {
    expect([2024, 2025, 2026, 2027, 2028].map(easter)).toEqual([
      "2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16",
    ]);
    for (const day of ["2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04", "2026-11-20", "2026-12-25"]) {
      expect(isBusinessDay(day), day).toBe(false);
    }
    expect(isBusinessDay("2026-02-18")).toBe(true);
    expect(isBusinessDay("2023-11-20")).toBe(true);
  });

  it("conta dias úteis como o mercado", () => {
    // Mesma quantidade de dias com taxa CDI publicada pelo Banco Central (série 12) em cada ano.
    expect(businessDaysBetween("2024-01-01", "2025-01-01")).toBe(253);
    expect(businessDaysBetween("2025-01-01", "2026-01-01")).toBe(252);
    expect(businessDaysBetween("2026-12-24", "2026-12-28")).toBe(1);
  });
});

describe("recorrência", () => {
  it("volta para o dia 31 depois de fevereiro", () => {
    const rule = { frequency: "monthly", startDate: "2026-01-31", endDate: null } as const;
    expect(occurrencesBetween(rule, "2026-01-01", "2026-05-31")).toEqual([
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31",
    ]);
  });

  it("respeita início, fim e intervalos maiores", () => {
    expect(occurrencesBetween({ frequency: "monthly", startDate: "2026-03-10", endDate: "2026-05-09" }, "2026-01-01", "2026-12-31")).toEqual(["2026-03-10", "2026-04-10"]);
    expect(occurrencesBetween({ frequency: "quarterly", startDate: "2025-11-15", endDate: null }, "2026-01-01", "2026-12-31")).toEqual(["2026-02-15", "2026-05-15", "2026-08-15", "2026-11-15"]);
    expect(occurrencesBetween({ frequency: "yearly", startDate: "2024-02-29", endDate: null }, "2026-01-01", "2028-12-31")).toEqual(["2026-02-28", "2027-02-28", "2028-02-29"]);
    expect(occurrencesBetween({ frequency: "weekly", startDate: "2026-12-04", endDate: null }, "2026-12-10", "2026-12-31")).toEqual(["2026-12-11", "2026-12-18", "2026-12-25"]);
    expect(occurrencesBetween({ frequency: "biweekly", startDate: "2026-12-04", endDate: null }, "2026-12-04", "2026-12-31")).toEqual(["2026-12-04", "2026-12-18"]);
  });

  it("acha a próxima e o peso no ano", () => {
    expect(nextOccurrence({ frequency: "monthly", startDate: "2026-01-05", endDate: null }, "2026-12-25")).toBe("2027-01-05");
    expect(nextOccurrence({ frequency: "monthly", startDate: "2026-01-05", endDate: "2026-06-01" }, "2026-12-25")).toBeNull();
    expect(yearlyAmount(4490, "monthly")).toBe(53880);
    expect(monthlyAmount(120000, "yearly")).toBe(10000);
  });

  it("separa o que vem todo mês do que só vem de tempos em tempos", () => {
    expect(FREQUENCIES.filter(isEveryMonth)).toEqual(["weekly", "biweekly", "monthly"]);
  });

  it("soma os próximos 12 meses contando quando começa e quando acaba", () => {
    const ahead = (over: Partial<RecurrenceRule>) =>
      yearAhead({ amount: 10000, frequency: "monthly", startDate: "2026-01-05", endDate: null, ...over }, "2026-12-29");
    expect(ahead({})).toBe(120000);
    expect(ahead({ startDate: "2026-01-31" })).toBe(120000);
    // Um curso de março a julho são cinco mensalidades, não doze.
    expect(ahead({ startDate: "2027-03-10", endDate: "2027-07-10" })).toBe(50000);
    expect(ahead({ startDate: "2027-09-10" })).toBe(40000);
    expect(ahead({ frequency: "yearly", startDate: "2020-10-22" })).toBe(10000);
    expect(ahead({ endDate: "2026-12-20" })).toBe(0);
  });

  it("diz quando se repete e até quando vale", () => {
    const say = (over: Partial<RecurrenceRule>, next = "2027-03-10") => describeSchedule({ frequency: "monthly", startDate: "2027-03-10", endDate: null, ...over }, next);
    expect(say({})).toBe("todo dia 10");
    expect(say({ endDate: "2027-07-10" })).toBe("todo dia 10 até 10/07/2027");
    expect(say({ frequency: "weekly", endDate: "2027-07-10" })).toBe("toda quarta até 10/07/2027");
    expect(say({ frequency: "quarterly" })).toBe("a cada 3 meses, próximo em 10/03");
    expect(say({ frequency: "quarterly", endDate: "2027-12-10" })).toBe("a cada 3 meses até 10/12/2027, próximo em 10/03");
  });
});
