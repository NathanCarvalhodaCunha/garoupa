import type { IsoDate, MonthKey } from "./dates";
import { invoiceMonthFor, type CardCycle } from "./cards";
import type { Cents } from "./money";
import { occurrencesBetween, type RecurrenceRule } from "./recurrence";
import type { EntryKind, FixedKind, InstallmentRef, LedgerEntry, Method } from "./types";

export interface LedgerTransaction {
  id: string;
  kind: EntryKind;
  description: string;
  amount: Cents;
  date: IsoDate;
  walletId: string;
  categoryId: string | null;
  method: Method;
  paid: boolean;
  recurringId: string | null;
  occurrenceDate: IsoDate | null;
  installment: InstallmentRef | null;
  invoiceMonth: MonthKey | null;
  notes?: string | null;
}

/** Aplicação que nasceu de um investimento fixo. As avulsas ficam só em Investimentos. */
export interface LedgerDeposit {
  id: string;
  description: string;
  amount: Cents;
  date: IsoDate;
  walletId: string;
  recurringId: string;
  occurrenceDate: IsoDate;
}

export interface LedgerRecurring extends RecurrenceRule {
  id: string;
  kind: FixedKind;
  description: string;
  amount: Cents;
  walletId: string;
  categoryId: string | null;
  method: Method;
  paused: boolean;
}

/** Um comparador só: o `localeCompare` monta outro a cada troca de idioma, e a lista longa levaria segundos. */
const byName = new Intl.Collator("pt-BR").compare;

export const occurrenceKey = (recurringId: string, date: IsoDate): string => `${recurringId}:${date}`;

export const depositEntry = ({ id, ...deposit }: LedgerDeposit): LedgerEntry => ({
  ...deposit,
  key: id,
  transactionId: null,
  depositId: id,
  kind: "investment",
  categoryId: null,
  method: "transfer",
  status: "done",
  installment: null,
  onCard: false,
  invoiceMonth: null,
  notes: null,
});

/**
 * O livro-caixa de um período. É a única fonte de números do sistema:
 * visão geral, categorias, orçamento e análises somam estas mesmas linhas,
 * por isso nunca discordam entre si.
 */
export function buildLedger(input: {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  transactions: LedgerTransaction[];
  deposits?: LedgerDeposit[];
  recurring: LedgerRecurring[];
  /** Ocorrências já registradas ou puladas, no formato de `occurrenceKey`. */
  settled: ReadonlySet<string>;
  cards: ReadonlyMap<string, CardCycle>;
}): LedgerEntry[] {
  const { from, to, today, transactions, deposits = [], recurring, settled, cards } = input;

  const entries = deposits.filter((d) => d.date >= from && d.date <= to).map(depositEntry);
  for (const t of transactions) {
    if (t.date < from || t.date > to) continue;
    const onCard = cards.has(t.walletId);
    entries.push({
      key: t.id,
      transactionId: t.id,
      depositId: null,
      kind: t.kind,
      description: t.description,
      amount: t.amount,
      date: t.date,
      walletId: t.walletId,
      categoryId: t.categoryId,
      method: t.method,
      // Compra no cartão já é gasto no dia da compra; o pagamento da fatura é só transferência.
      status: (onCard ? t.date <= today : t.paid) ? "done" : "pending",
      recurringId: t.recurringId,
      occurrenceDate: t.occurrenceDate,
      installment: t.installment,
      onCard,
      invoiceMonth: t.invoiceMonth,
      notes: t.notes ?? null,
    });
  }

  for (const rule of recurring) {
    if (rule.paused) continue;
    const card = cards.get(rule.walletId);
    for (const date of occurrencesBetween(rule, from, to)) {
      const key = occurrenceKey(rule.id, date);
      if (settled.has(key)) continue;
      entries.push({
        key,
        transactionId: null,
        depositId: null,
        kind: rule.kind,
        description: rule.description,
        amount: rule.amount,
        date,
        walletId: rule.walletId,
        categoryId: rule.categoryId,
        method: rule.method,
        status: "pending",
        recurringId: rule.id,
        occurrenceDate: date,
        installment: null,
        onCard: Boolean(card),
        invoiceMonth: card ? invoiceMonthFor(date, card) : null,
        notes: null,
      });
    }
  }

  return entries.sort((a, b) => (a.date === b.date ? byName(a.description, b.description) : a.date < b.date ? 1 : -1));
}

export interface Tally {
  done: Cents;
  pending: Cents;
  total: Cents;
  count: number;
}

const emptyTally = (): Tally => ({ done: 0, pending: 0, total: 0, count: 0 });

function add(tally: Tally, entry: LedgerEntry): Tally {
  tally[entry.status] += entry.amount;
  tally.total += entry.amount;
  tally.count += 1;
  return tally;
}

export function tally(entries: Iterable<LedgerEntry>, kind: FixedKind): Tally {
  const result = emptyTally();
  for (const entry of entries) if (entry.kind === kind) add(result, entry);
  return result;
}

/** Totais por categoria, forma de pagamento, conta ou o que for, do maior para o menor. */
export function tallyBy<K>(
  entries: Iterable<LedgerEntry>,
  kind: FixedKind,
  keyOf: (entry: LedgerEntry) => K,
): Array<Tally & { key: K }> {
  const groups = new Map<K, Tally>();
  for (const entry of entries) {
    if (entry.kind !== kind) continue;
    const key = keyOf(entry);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = emptyTally()));
    add(group, entry);
  }
  return [...groups].map(([key, t]) => ({ key, ...t })).sort((a, b) => b.total - a.total);
}

export const isOverdue = (entry: LedgerEntry, today: IsoDate): boolean =>
  entry.status === "pending" && entry.date < today;

/**
 * Só acontece quando a pessoa confirma. O fixo pago sozinho não espera ninguém, a não
 * ser que ela o tenha devolvido para pendente. `automatic` traz as regras pagas sozinhas.
 */
export const needsConfirming = (entry: LedgerEntry, automatic: ReadonlySet<string>): boolean =>
  entry.status === "pending" && (entry.transactionId !== null || entry.recurringId === null || !automatic.has(entry.recurringId));

/** Gasto do dia a dia: nem fixo, nem parcela. É o que dá para controlar no mês. */
export const isVariable = (entry: LedgerEntry): boolean =>
  entry.kind === "expense" && !entry.recurringId && !entry.installment;
