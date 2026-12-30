import { addDays, dayOf, diffDays, formatDayMonth, monthOf, relativeDay, type IsoDate, type MonthKey } from "./dates";
import { groupBy } from "./group";
import { isOverdue, isVariable, tallyBy } from "./ledger";
import { formatMoney, formatPercent, sum, type Cents } from "./money";
import type { Outlook } from "./outlook";
import { yearlyAmount, type Frequency } from "./recurrence";
import { joinList, plural } from "./text";
import type { LedgerEntry } from "./types";

export type InsightTone = "alert" | "watch" | "good" | "info";
export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  detail: string;
  href: string;
}

/**
 * Compara o dia a dia do mês com a média dos anteriores até o mesmo dia. Comparar
 * um mês pela metade com meses inteiros faria todo começo de mês parecer economia.
 * Fixo e parcela ficam de fora: o que começou no mês passado ficaria sempre acima da média.
 */
export function categoryShifts(input: {
  entries: LedgerEntry[];
  history: LedgerEntry[];
  today: IsoDate;
}): Array<{ categoryId: string | null; current: Cents; usual: Cents; change: Cents }> {
  const { entries, history, today } = input;
  const day = dayOf(today);
  const months = new Set(history.map((e) => monthOf(e.date)));
  if (months.size === 0) return [];
  const upToNow = (list: LedgerEntry[]) => list.filter((e) => isVariable(e) && e.status === "done" && dayOf(e.date) <= day);
  const current = new Map(tallyBy(upToNow(entries), "expense", (e) => e.categoryId).map((t) => [t.key, t.total]));
  const past = new Map(tallyBy(upToNow(history), "expense", (e) => e.categoryId).map((t) => [t.key, t.total]));
  return [...new Set([...current.keys(), ...past.keys()])]
    .map((categoryId) => {
      const now = current.get(categoryId) ?? 0;
      const usual = Math.round((past.get(categoryId) ?? 0) / months.size);
      return { categoryId, current: now, usual, change: now - usual };
    })
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

export interface PriceChange {
  recurringId: string;
  description: string;
  before: Cents;
  after: Cents;
  /** Preço que era sempre o mesmo (assinatura, aluguel). Senão, é conta que varia, como a de luz. */
  steady: boolean;
  /** Diferença somada em um ano. */
  yearly: Cents;
}

/** Fixos que neste mês vieram diferentes do que vinham sendo. */
export function findPriceChanges(
  rows: Array<{ recurringId: string; description: string; amount: Cents; date: IsoDate; frequency: Frequency }>,
  month: MonthKey,
): PriceChange[] {
  const changes: PriceChange[] = [];
  for (const [recurringId, list] of groupBy(rows, (r) => r.recurringId)) {
    const ordered = list.toSorted((a, b) => a.date.localeCompare(b.date));
    const last = ordered.findLastIndex((r) => monthOf(r.date) === month);
    const previous = ordered.slice(Math.max(0, last - 3), last).map((r) => r.amount);
    if (last < 0 || previous.length === 0) continue;
    const { description, amount: after, frequency } = ordered[last];
    const steady = previous.length > 1 && previous.every((amount) => amount === previous[0]);
    const before = steady ? previous[0] : Math.round(sum(previous) / previous.length);
    const change = Math.abs(after - before);
    // Conta de luz varia todo mês; só vale avisar quando foge do normal.
    if (steady ? change / before < 0.03 : change / before < 0.2 || change < 1000) continue;
    changes.push({ recurringId, description, before, after, steady, yearly: yearlyAmount(after - before, frequency) });
  }
  return changes.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
}

/** Até três nomes; o resto vira "e 2 outras". */
const upToThree = (names: string[]): string => joinList(names.length > 3 ? [...names.slice(0, 3), plural(names.length - 3, "outra", "outras")] : names);

export function buildInsights(input: {
  today: IsoDate;
  outlook: Outlook;
  entries: LedgerEntry[];
  /** Contas de meses anteriores que continuam sem pagar. */
  late?: LedgerEntry[];
  history: LedgerEntry[];
  /** Vencimentos de hoje em diante, inclusive do mês que vem. */
  upcoming: LedgerEntry[];
  categories: ReadonlyMap<string, { name: string; budget: Cents | null }>;
  invoices: Array<{ walletId: string; card: string; closesOn: IsoDate; nextDueOn: IsoDate; status: string; dueOn: IsoDate; left: Cents }>;
  priceChanges: PriceChange[];
}): Insight[] {
  const { today, outlook, entries, late = [], history, upcoming, categories, invoices, priceChanges } = input;
  const insights: Insight[] = [];

  const overdue = [...late, ...entries].filter((e) => e.kind === "expense" && !e.onCard && isOverdue(e, today)).sort((a, b) => a.date.localeCompare(b.date));
  if (overdue.length) {
    insights.push({
      id: "overdue",
      tone: "alert",
      title: `${plural(overdue.length, "conta passou", "contas passaram")} do vencimento`,
      detail: `${upToThree(overdue.map((e) => e.description))}. Se já pagou, é só confirmar.`,
      href: "/transacoes?situacao=pendentes",
    });
  }
  for (const invoice of invoices) {
    if (invoice.status === "overdue") {
      insights.push({
        id: `invoice-late:${invoice.walletId}`,
        tone: "alert",
        title: `A fatura do ${invoice.card} está atrasada`,
        detail: `Faltam ${formatMoney(invoice.left)}. Venceu ${relativeDay(invoice.dueOn, today)}.`,
        href: `/contas/${invoice.walletId}`,
      });
    }
  }
  if (outlook.base > 0 && outlook.free < 0) {
    insights.push({
      id: "over",
      tone: "alert",
      title: `O mês passou ${formatMoney(-outlook.free)} do ${outlook.baseSource === "limit" ? "seu teto" : "que entra"}`,
      detail: "Já conta o que foi gasto, o que ainda vence e o que você guardou.",
      href: "/analises",
    });
  }

  for (const row of tallyBy(entries, "expense", (e) => e.categoryId)) {
    const category = row.key ? categories.get(row.key) : undefined;
    if (!category?.budget) continue;
    const used = row.total / category.budget;
    if (used > 1) {
      insights.push({
        id: `budget-over:${row.key}`,
        tone: "alert",
        title: `${category.name} passou do limite`,
        detail: `Já soma ${formatMoney(row.total)} de ${formatMoney(category.budget)} no mês.`,
        href: "/orcamento",
      });
    } else if (used >= 0.8) {
      insights.push({
        id: `budget-near:${row.key}`,
        tone: "watch",
        title: `${category.name} chegou a ${formatPercent(used)} do limite`,
        detail: `Restam ${formatMoney(category.budget - row.total)} até o fim do mês.`,
        href: "/orcamento",
      });
    }
  }

  const soon = upcoming.filter((e) => e.kind === "expense" && !e.onCard && e.status === "pending" && e.date >= today && e.date <= addDays(today, 3));
  if (soon.length) {
    insights.push({
      id: "soon",
      tone: "watch",
      title: `${plural(soon.length, "conta vence", "contas vencem")} nos próximos dias`,
      detail: `${upToThree(soon.map((e) => `${e.description} (${relativeDay(e.date, today)})`))}.`,
      href: "/transacoes?situacao=pendentes",
    });
  }

  for (const { recurringId, description, before, after, steady, yearly } of priceChanges.slice(0, 2)) {
    const up = after > before;
    insights.push({
      id: `price:${recurringId}`,
      tone: up ? "watch" : "good",
      title: steady ? `${description}: ${up ? "o preço subiu" : "o preço baixou"}` : `${description}: veio ${up ? "acima" : "abaixo"} do normal`,
      detail: steady
        ? `Foi de ${formatMoney(before)} para ${formatMoney(after)}. Em um ano, ${formatMoney(Math.abs(yearly))} ${up ? "a mais" : "a menos"}.`
        : `Desta vez foram ${formatMoney(after)}. Costuma ficar perto de ${formatMoney(before)}.`,
      href: "/fixos",
    });
  }

  const shift = categoryShifts({ entries, history, today }).find((s) => s.usual > 0 && Math.abs(s.change) >= 5000 && Math.abs(s.change) / s.usual >= 0.25);
  if (shift) {
    const name = (shift.categoryId && categories.get(shift.categoryId)?.name) || "Sem categoria";
    const up = shift.change > 0;
    insights.push({
      id: "shift",
      tone: up ? "watch" : "good",
      title: `${name}: ${formatMoney(Math.abs(shift.change))} ${up ? "acima" : "abaixo"} do seu normal`,
      detail: `Até hoje foram ${formatMoney(shift.current)}, sem contar fixos e parcelas. Nesta altura do mês, costumam ser ${formatMoney(shift.usual)}.`,
      href: "/analises",
    });
  }

  for (const invoice of invoices) {
    const days = diffDays(today, invoice.closesOn);
    if (days >= 0 && days <= 5) {
      insights.push({
        id: `closing:${invoice.walletId}`,
        tone: "info",
        title: `O ${invoice.card} fecha ${relativeDay(invoice.closesOn, today)}`,
        detail: `Compras a partir do fechamento só vencem em ${formatDayMonth(invoice.nextDueOn)}.`,
        href: `/contas/${invoice.walletId}`,
      });
    }
  }

  if (insights.every((i) => i.tone !== "alert") && outlook.base > 0 && outlook.projectedFree > 0) {
    insights.push({
      id: "on-track",
      tone: "good",
      title: `Nesse ritmo, sobram ${formatMoney(outlook.projectedFree)} no fim do mês`,
      detail: "A conta considera o que ainda vence e a sua média de gastos do dia a dia.",
      href: "/analises",
    });
  }

  const weight: Record<InsightTone, number> = { alert: 0, watch: 1, good: 2, info: 3 };
  return insights.sort((a, b) => weight[a.tone] - weight[b.tone]);
}
