import { addDays, addMonths, type IsoDate } from "../dates";
import type { InvoicePeriod } from "../cards";
import { groupBy } from "../group";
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

/** As palavras de 4 letras ou mais e todos os começos delas. */
function vocabulary(text: string) {
  const words = normalize(text).split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  return { words, starts: new Set(words.flatMap((word) => Array.from({ length: word.length - 3 }, (_, i) => word.slice(0, i + 4)))) };
}
type Vocabulary = ReturnType<typeof vocabulary>;
/** Alguma palavra de um é o começo de alguma do outro, como "energ" e "energia". */
const shareWord = (a: Vocabulary, b: Vocabulary) => a.words.some((word) => b.starts.has(word)) || b.words.some((word) => a.starts.has(word));

/**
 * Compara o extrato com o que já existe. A ordem do resultado é a das linhas. Cada linha olha só os dias
 * perto dela, e cada lançamento ou fixo explica uma linha só.
 */
export function matchRows(rows: readonly ImportedRow[], known: readonly Known[], expected: readonly Expected[]): RowMatch[] {
  const keyed = groupBy(known, (k) => k.importKey);
  const imported = rows.map((row) => keyed.get(row.key)?.shift());
  const result: Array<RowMatch | null> = imported.map((found) => (found ? { state: "imported" } : null));

  const used = new Set(imported);
  const twins = groupBy(known.filter((k) => !used.has(k)), (k) => `${k.effect} ${k.date}`);
  rows.forEach((row, i) => {
    if (result[i]) return;
    const take = (days: number) => twins.get(`${row.amount} ${addDays(row.date, days)}`)?.shift();
    const twin = take(0) ?? take(-1) ?? take(1) ?? take(-2) ?? take(2) ?? take(-3) ?? take(3);
    if (twin) result[i] = { state: "similar", description: twin.description, date: twin.date };
  });

  const due = groupBy(expected, (d) => d.date);
  const names = new Map([...new Set(expected.map((d) => d.description))].map((name) => [name, vocabulary(name)]));
  rows.forEach((row, i) => {
    if (result[i]) return;
    const kind = row.amount < 0 ? "expense" : "income";
    const amount = Math.abs(row.amount);
    const text = vocabulary(row.description);
    const sharing = new Set([...names].filter(([, name]) => shareWord(name, text)).map(([name]) => name));
    let best: { rule: Expected; score: number } | null = null;
    for (let away = 10; away >= -10; away--) {
      const days = Math.abs(away);
      for (const rule of due.get(addDays(row.date, away)) ?? []) {
        if (rule.kind !== kind) continue;
        const gap = Math.abs(rule.amount - amount) / rule.amount;
        const named = sharing.has(rule.description);
        // Mesmo nome aceita conta que varia, como a luz; sem o nome, só o valor exato e perto da data.
        if (!(named && gap <= 0.5) && !(gap === 0 && days <= 4)) continue;
        const score = days + gap * 10 - (named ? 20 : 0);
        if (!best || score < best.score) best = { rule, score };
      }
    }
    const rule = best?.rule;
    if (rule) due.set(rule.date, due.get(rule.date)!.filter((other) => other !== rule));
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
