import { addMonths, diffDays, type IsoDate } from "../dates";
import type { InvoicePeriod } from "../cards";
import type { Cents } from "../money";
import { normalize } from "../text";
import type { EntryKind } from "../types";
import type { ImportedRow } from "./types";

/** Lançamento que já existe na conta. */
export interface Known {
  id: string;
  description: string;
  /** Efeito no saldo desta conta: negativo saiu, positivo entrou. */
  effect: Cents;
  date: IsoDate;
  importKey: string | null;
}

/** Gasto ou receita fixa que ainda espera confirmação. */
export interface Expected {
  recurringId: string;
  date: IsoDate;
  kind: EntryKind;
  description: string;
  amount: Cents;
}

export type RowMatch =
  | { state: "new" }
  /** Veio deste mesmo extrato antes. */
  | { state: "imported" }
  /** Já foi anotado à mão, ou veio de outro arquivo. */
  | { state: "similar"; description: string; date: IsoDate }
  | { state: "fixed"; description: string; date: IsoDate; recurringId: string };

const words = (text: string) => normalize(text).split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
const shareWord = (a: string, b: string) => {
  const other = words(b);
  return words(a).some((word) => other.some((o) => o.startsWith(word) || word.startsWith(o)));
};

/** Tira de `pool` o melhor candidato, para que cada um só explique uma linha. */
function take<T>(pool: Set<T>, score: (item: T) => number | null): T | null {
  let best: { item: T; score: number } | null = null;
  for (const item of pool) {
    const value = score(item);
    if (value !== null && (!best || value < best.score)) best = { item, score: value };
  }
  if (best) pool.delete(best.item);
  return best?.item ?? null;
}

/** Compara o extrato com o que já existe. A ordem do resultado é a das linhas. */
export function matchRows(rows: readonly ImportedRow[], known: readonly Known[], expected: readonly Expected[]): RowMatch[] {
  const free = new Set(known);
  const due = new Set(expected);
  const result: Array<RowMatch | null> = rows.map((row) => (take(free, (k) => (k.importKey === row.key ? 0 : null)) ? { state: "imported" } : null));
  rows.forEach((row, i) => {
    if (result[i]) return;
    const twin = take(free, (k) => {
      const days = Math.abs(diffDays(k.date, row.date));
      return k.effect === row.amount && days <= 3 ? days : null;
    });
    if (twin) result[i] = { state: "similar", description: twin.description, date: twin.date };
  });
  rows.forEach((row, i) => {
    if (result[i]) return;
    const kind = row.amount < 0 ? "expense" : "income";
    const amount = Math.abs(row.amount);
    const rule = take(due, (d) => {
      const days = Math.abs(diffDays(d.date, row.date));
      if (d.kind !== kind || days > 10) return null;
      const gap = Math.abs(d.amount - amount) / d.amount;
      const named = shareWord(d.description, row.description);
      // Mesmo nome aceita conta que varia, como a luz; sem o nome, só o valor exato e perto da data.
      return (named && gap <= 0.5) || (gap === 0 && days <= 4) ? days + gap * 10 - (named ? 20 : 0) : null;
    });
    result[i] = rule ? { state: "fixed", description: rule.description, date: rule.date, recurringId: rule.recurringId } : { state: "new" };
  });
  return result as RowMatch[];
}

/**
 * A fatura traz parcelas com a data da compra, de meses atrás. Aqui cada parcela
 * conta no mês dela, então a data anda de mês em mês até cair no período da fatura.
 */
export function dateInInvoice(date: IsoDate, period: Pick<InvoicePeriod, "opensOn">): IsoDate {
  for (let n = 1; date < period.opensOn && n <= 120; n++) {
    const moved = addMonths(date, n);
    if (moved >= period.opensOn) return moved;
  }
  return date;
}

/** "Pagamento de fatura" no extrato da conta, "Pagamento recebido" no do cartão. */
export const looksLikeInvoicePayment = (description: string, onCard: boolean): boolean => {
  const text = normalize(description);
  return onCard ? /\b(pagamento|pagto|pgto|pag)\b/.test(text) : /\b(pagamento|pagto|pgto|pag|debito aut\w*)\b.*\b(fatura|cartao|card)\b|\bfatura\b/.test(text);
};
