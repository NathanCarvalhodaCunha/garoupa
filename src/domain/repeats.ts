import { addMonths, diffDays, type IsoDate } from "./dates";
import { groupBy } from "./group";
import { sum, type Cents } from "./money";
import { normalize } from "./text";
import type { FixedKind, LedgerEntry, Method } from "./types";

export interface Repeat {
  key: string;
  kind: FixedKind;
  description: string;
  amount: Cents;
  walletId: string;
  categoryId: string | null;
  method: Method;
  nextDate: IsoDate;
  times: number;
}

/**
 * Acha assinaturas e contas esquecidas: o que aparece uma vez por mês, com valor
 * parecido, por pelo menos três meses, e ainda não foi cadastrado como fixo.
 */
export function findRepeats(entries: LedgerEntry[], known: Iterable<string>, today: IsoDate): Repeat[] {
  const registered = new Set([...known].map(normalize));
  const loose = entries.filter((e) => e.transactionId && !e.recurringId && !e.installment && e.status === "done" && !registered.has(normalize(e.description)));
  const repeats: Repeat[] = [];
  for (const [key, list] of groupBy(loose, (e) => `${e.kind}:${normalize(e.description)}`)) {
    if (list.length < 3) continue;
    const ordered = list.toSorted((a, b) => a.date.localeCompare(b.date));
    const last = ordered.at(-1)!;
    const monthly = ordered.slice(1).every((e, i) => {
      const gap = diffDays(ordered[i].date, e.date);
      return gap >= 26 && gap <= 35;
    });
    const amounts = ordered.map((e) => e.amount);
    if (!monthly || Math.max(...amounts) > Math.min(...amounts) * 1.25 || diffDays(last.date, today) > 40) continue;
    let months = 1;
    while (addMonths(last.date, months) < today) months++;
    const steady = amounts.at(-1) === amounts.at(-2);
    repeats.push({
      key, kind: last.kind, description: last.description, amount: steady ? last.amount : Math.round(sum(amounts) / amounts.length), walletId: last.walletId,
      categoryId: last.categoryId, method: last.method, nextDate: addMonths(last.date, months), times: ordered.length,
    });
  }
  return repeats.sort((a, b) => b.amount - a.amount);
}
