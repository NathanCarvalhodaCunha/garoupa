import { sum } from "@/domain/money";
import type { Note } from "@/domain/types";

/** Um mês de mentira para mostrar as telas. As contas fecham, a pessoa não existe. */
export const TODAY = "2026-03-17";

const running = (days: number[]) => days.map((_, i) => sum(days.slice(0, i + 1)) * 100);

/** Gasto somado dia a dia até hoje, e a média dos três meses anteriores. */
export const PACE = running([30, 62, 84, 0, 190, 45, 210, 0, 24, 1485, 38, 0, 56, 96, 280, 22, 41]);
export const USUAL = running([60, 45, 120, 30, 210, 80, 150, 40, 35, 1520, 60, 90, 45, 170, 320, 40, 55, 60, 35, 140, 160, 45, 70, 30, 95, 60, 50, 180, 70, 45, 40]);

export const DUE: Array<{ name: string; detail: string; value: number; icon: string; color: Note; income?: boolean }> = [
  { name: "Internet", detail: "Amanhã, automático", value: 9_990, icon: "plug", color: "mico" },
  { name: "Academia", detail: "Sexta, no cartão", value: 8_990, icon: "heart", color: "arara" },
  { name: "Aula de inglês", detail: "Segunda, Pix", value: 32_000, icon: "book", color: "garca" },
  { name: "Reembolso", detail: "Terça, a receber", value: 45_000, icon: "gift", color: "beija-flor", income: true },
];

const income = { done: 480_000, pending: 45_000, total: 525_000, count: 2 };
const spent = PACE.at(-1)!;
const upcoming = sum(DUE.filter((bill) => !bill.income).map((bill) => bill.value));
const saved = 96_500;
const free = income.total - spent - upcoming - saved;

/** O mesmo mês, nos campos que o Painel recebe. */
export const OUTLOOK = {
  month: TODAY.slice(0, 7), base: income.total, baseSource: "income" as const, income, spent, upcoming, saved, free,
  daysLeft: 15, perDay: Math.floor(free / 15), pace: 6_900, elapsed: 17 / 31,
};

/** Cartão que fecha dia 27 e vence dia 5, com as parcelas que já foram compradas. */
export const CARD = { closingDay: 27, dueDay: 5 };
export const INVOICES = {
  months: ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"],
  installments: [64_000, 64_000, 51_000, 51_000, 22_000, 22_000],
  purchases: [118_000, 0, 0, 0, 0, 0],
};
