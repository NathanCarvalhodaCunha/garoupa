import type { ComponentProps } from "react";
import { EntryDays, EntryList } from "./entry-list";

/** Cada linha pesa uns 3 KB na página. Sem um teto, um mês com milhares delas prenderia o aparelho e o servidor, que é de todos. */
export const MOST_ROWS = 1_000;

const Cut = ({ shown, total }: { shown: number; total: number }) =>
  shown < total && (
    <p className="mt-5 text-sm text-ink-2">
      Aqui aparecem {shown.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")} lançamentos. Para achar os outros, use a busca e os filtros em Transações.
    </p>
  );

/** Os lançamentos por dia, já na ordem em que aparecem, até onde a página aguenta. */
export function Entries({ entries, transfers = [], moves = [], ...rest }: ComponentProps<typeof EntryDays>) {
  const last = entries.length > MOST_ROWS ? entries[MOST_ROWS - 1].date : null;
  // Depois do último dia mostrado, uma transferência sozinha pareceria ser tudo o que houve naquele dia.
  const inside = ({ date }: { date: string }) => last === null || (rest.oldestFirst ? date <= last : date >= last);
  const list = { entries: entries.slice(0, MOST_ROWS), transfers: transfers.filter(inside), moves: moves.filter(inside).slice(0, MOST_ROWS) };
  return (
    <>
      <EntryDays {...rest} {...list} />
      <Cut shown={list.entries.length + list.transfers.length + list.moves.length} total={entries.length + transfers.length + moves.length} />
    </>
  );
}

/** O que falta confirmar, começando pelo mais antigo. */
export const WaitingEntries = ({ entries, ...rest }: ComponentProps<typeof EntryList>) => (
  <>
    <EntryList {...rest} entries={entries.slice(0, MOST_ROWS)} />
    <Cut shown={Math.min(entries.length, MOST_ROWS)} total={entries.length} />
  </>
);
