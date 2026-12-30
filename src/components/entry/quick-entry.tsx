"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { suggestCategory } from "@/domain/categories";
import { relativeDay } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { completeEntry, parseQuickEntry } from "@/domain/quick-entry";
import { FREQUENCY_LABEL } from "@/domain/recurrence";
import { METHOD_LABEL } from "@/domain/types";
import { deleteTransaction, saveRecurring, saveTransaction } from "@/server/actions/finance";
import { Amount, cx } from "../ui/basics";
import { Button, ErrorText } from "../ui/controls";
import { useRun, useSave } from "../use-save";
import { typed } from "../tutorial/store";
import { lastWallet, rememberWallet, type Book } from "./book";
import { openWindow } from "./store";

/** Entende a frase e completa com o que a pessoa costuma usar. */
export function readPhrase(text: string, book: Book, learned: ReadonlyMap<string, string>) {
  const parsed = parseQuickEntry(text, { today: book.today, wallets: book.wallets });
  const { walletId, method } = completeEntry(parsed, book.wallets, lastWallet());
  const categoryId = suggestCategory(parsed.description, parsed.kind, book.categories, learned);
  const wallet = book.wallets.find((w) => w.id === walletId);
  const category = book.categories.find((c) => c.id === categoryId);
  return { ...parsed, walletId, method, categoryId, wallet, category };
}
export type Phrase = ReturnType<typeof readPhrase>;

export function PhraseSummary({ phrase, today }: { phrase: Phrase; today: string }) {
  const { kind, amount, installments, frequency, wallet, category, method, date } = phrase;
  return (
    <>
      {frequency ? (kind === "income" ? "Receita fixa" : "Gasto fixo") : kind === "income" ? "Receita" : "Gasto"} de <strong className="fig text-ink">{formatMoney(amount ?? 0)}</strong>
      {installments > 1 && ` em ${installments} vezes`}
      {phrase.description && <>, <strong className="text-ink">{phrase.description}</strong></>}
      {frequency ? `, ${FREQUENCY_LABEL[frequency].toLowerCase()}, a partir de ${relativeDay(date, today)}` : `, ${relativeDay(date, today)}`}
      {wallet && (wallet.card ? `, no ${wallet.name}` : `, ${METHOD_LABEL[method].toLowerCase()}, ${wallet.name}`)}
      {category ? `. Categoria: ${category.name}.` : ". Sem categoria."}
    </>
  );
}

export function usePhrase(book: Book) {
  const learned = useMemo(() => new Map(book.learned), [book.learned]);
  const form = useSave();
  const { run } = useRun();
  return {
    ...form,
    read: (text: string) => readPhrase(text, book, learned),
    review: (phrase: Phrase) => openWindow({ type: "new", draft: { ...phrase, toWalletId: null, invoiceMonth: null } }),
    commit(phrase: Phrase, done: () => void) {
      const { kind, amount, walletId, categoryId, method, date, frequency, installments } = phrase;
      if (amount === null || !walletId) return form.fail("Escreva também o valor. Por exemplo: padaria 12,50.");
      const description = phrase.description || phrase.category?.name || (kind === "income" ? "Receita" : "Gasto");
      if (frequency) {
        return form.save(
          () => saveRecurring({ id: null, input: { kind, description, amount, walletId, categoryId, method, frequency, nextDate: date, endDate: null, autopay: false, investmentId: null } }),
          () => { done(); toast(`${description}: fixo salvo`); },
        );
      }
      form.save(
        () => saveTransaction({ id: null, input: { kind, description, amount, date, walletId, categoryId, method, paid: date <= book.today, installments, invoiceMonth: null, notes: null } }),
        (ids) => {
          rememberWallet(walletId);
          done();
          toast(<span>{description}, <Amount value={amount} />: salvo</span>, { action: { label: "Desfazer", onClick: () => run(() => deleteTransaction({ id: ids[0], scope: "all" })) } });
        },
      );
    },
  };
}

const EXAMPLES = "mercado 82,50 ontem no débito";

export function QuickEntry({ book }: { book: Book }) {
  const [own, setText] = useState("");
  // Durante o tutorial, quem escreve é ele. O que a pessoa tinha começado volta depois.
  const text = typed.use() ?? own;
  const quick = usePhrase(book);
  const phrase = text.trim() ? quick.read(text) : null;
  return (
    <form
      className="relative" data-tutorial="escrever"
      onSubmit={(event) => {
        event.preventDefault();
        if (phrase) quick.commit(phrase, () => setText(""));
      }}
    >
      <div className="flex gap-2">
        <input
          aria-label="Lançar escrevendo" aria-describedby="frase-lida" autoComplete="off" enterKeyHint="done"
          className="field flex-1" placeholder={`Escreva: ${EXAMPLES}`} value={text}
          onChange={(event) => { setText(event.target.value); quick.clear(); }}
        />
        {phrase && <Button type="submit" pending={quick.pending}>Salvar</Button>}
      </div>
      {/* Fica por cima da página: ler a frase não pode empurrar o que está embaixo. */}
      <div id="frase-lida" data-tutorial="escrever" aria-live="polite" className={cx("text-[0.95rem] text-ink-2", phrase && "absolute inset-x-0 top-full z-20 mt-2 rounded-control bg-surface p-3 shadow-[0_12px_32px_rgb(3_12_18/0.22)]")}>
        {phrase && (phrase.amount !== null ? (
          <p><PhraseSummary phrase={phrase} today={book.today} /> <button type="button" className="link" onClick={() => { quick.review(phrase); setText(""); }}>Ajustar</button></p>
        ) : <p>Falta o valor.</p>)}
        {phrase && quick.error && <p role="alert" className="mt-1 font-semibold text-danger"><ErrorText>{quick.error}</ErrorText></p>}
      </div>
    </form>
  );
}
