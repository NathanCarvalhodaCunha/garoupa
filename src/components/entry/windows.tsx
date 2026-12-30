"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatDate, minDate } from "@/domain/dates";
import { normalize } from "@/domain/text";
import type { FixedKind, LedgerEntry } from "@/domain/types";
import { BookOpenIcon, PlusIcon } from "../icons";
import { NAV } from "../shell/routes";
import { openTutorial, stepIsOpen } from "../tutorial/store";
import { cx } from "../ui/basics";
import { Button, ErrorText, Field, Input, MoneyInput } from "../ui/controls";
import { Dialog, DialogActions } from "../ui/overlays";
import type { Book } from "./book";
import { EntryForm } from "./entry-form";
import { PhraseSummary, usePhrase } from "./quick-entry";
import { openWindow, useWindow } from "./store";
import { useEntryActions } from "./use-entry-actions";

const close = () => openWindow(null);

/** Todas as janelas de lançamento, montadas uma vez no layout. */
export function EntryWindows({ book }: { book: Book }) {
  const open = useWindow();
  const pathname = usePathname();
  // Trocar de página fecha a janela: ela falava da tela anterior.
  useEffect(() => close, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (stepIsOpen()) return;
      const typing = (event.target as HTMLElement).closest?.("input, textarea, select, [contenteditable], [role=dialog], [role=menu]");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openWindow({ type: "command" });
      } else if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        openWindow({ type: "new" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const props = { open: true, onOpenChange: (next: boolean) => { if (!next) close(); } };
  if (!open) return null;
  if (open.type === "command") return <Dialog {...props} title="Ir para ou lançar"><Command book={book} /></Dialog>;
  if (open.type === "pay") return <Dialog {...props} title={CONFIRM[open.entry.kind].title}><PayForm entry={open.entry} today={book.today} /></Dialog>;
  if (open.type === "transfer") {
    const { id, ...draft } = open.transfer;
    return <Dialog {...props} title="Editar transferência"><EntryForm key={id} book={book} transferId={id} draft={{ ...draft, kind: "transfer" }} onDone={close} /></Dialog>;
  }
  if (open.type === "edit") return <Dialog {...props} title="Editar transação"><EntryForm key={open.entry.key} book={book} entry={open.entry} onDone={close} /></Dialog>;
  const title = open.draft?.invoiceMonth ? "Pagar fatura" : open.draft?.kind === "transfer" ? "Transferir" : "Nova transação";
  return <Dialog {...props} title={title}><EntryForm book={book} draft={open.draft} onDone={close} /></Dialog>;
}

const CONFIRM: Record<FixedKind, { title: string; when: string; day: string }> = {
  expense: { title: "Confirmar pagamento", when: "com vencimento em", day: "Paguei em" },
  income: { title: "Confirmar recebimento", when: "com vencimento em", day: "Recebi em" },
  investment: { title: "Confirmar aplicação", when: "com aplicação prevista para", day: "Apliquei em" },
};

function PayForm({ entry, today }: { entry: LedgerEntry; today: string }) {
  const [amount, setAmount] = useState<number | null>(entry.amount);
  const [paidOn, setPaidOn] = useState(minDate(entry.date, today));
  const actions = useEntryActions();
  const { when, day } = CONFIRM[entry.kind];
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (amount) actions.pay(entry, { amount, paidOn, done: close }); }} className="space-y-4">
      <p className="text-ink-2"><strong className="text-ink">{entry.description}</strong>, {when} {formatDate(entry.date)}. Se desta vez o valor foi outro, ajuste aqui. Os próximos meses continuam como estão.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor">{(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus />}</Field>
        {!entry.onCard && <Field label={day}>{(p) => <Input {...p} type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}</Field>}
      </div>
      <DialogActions>
        <Button look="plain" onClick={close}>Cancelar</Button>
        <Button type="submit" pending={actions.pending} disabled={!amount}>Confirmar</Button>
      </DialogActions>
    </form>
  );
}

function Command({ book }: { book: Book }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const quick = usePhrase(book);
  const phrase = text.trim() ? quick.read(text) : null;
  const query = normalize(text);
  const pages = NAV.filter((item) => !query || normalize(`${item.label} ${item.words}`).includes(query));

  const options = [
    ...(phrase && phrase.amount !== null ? [{ key: "lancar", icon: PlusIcon, label: <PhraseSummary phrase={phrase} today={book.today} />, run: () => quick.commit(phrase, close) }] : []),
    ...(!query || "nova transacao lancar".includes(query) ? [{ key: "nova", icon: PlusIcon, label: "Nova transação", run: () => openWindow({ type: "new" }) }] : []),
    ...pages.map((page) => ({ key: page.href, icon: page.icon, label: page.label, run: () => { close(); router.push(page.href); } })),
    ...(!query || "ver o tutorial ajuda como usar aprender".includes(query) ? [{ key: "tutorial", icon: BookOpenIcon, label: "Ver o tutorial", run: () => { close(); openTutorial(); } }] : []),
  ];
  const active = Math.min(index, options.length - 1);

  return (
    <div>
      <input
        className="field" autoFocus role="combobox" aria-expanded aria-controls="comandos" aria-activedescendant={options[active] ? `cmd-${options[active].key}` : undefined}
        aria-label="O que você quer fazer" placeholder="almoço 32 no pix, ou o nome de uma tela" autoComplete="off" value={text}
        onChange={(event) => { setText(event.target.value); setIndex(0); quick.clear(); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setIndex((active + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            options[active]?.run();
          }
        }}
      />
      <ul id="comandos" role="listbox" aria-label="Opções" className="mt-3 max-h-[50dvh] overflow-y-auto">
        {options.map((option, i) => (
          <li
            key={option.key} id={`cmd-${option.key}`} role="option" aria-selected={i === active}
            onClick={option.run} onPointerMove={() => setIndex(i)}
            className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 py-2", i === active && "bg-well")}
          >
            <option.icon size={19} className="shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0">{option.label}</span>
          </li>
        ))}
        {options.length === 0 && <li className="px-3 py-4 text-ink-2">Nada com esse nome. Para lançar, escreva também o valor.</li>}
      </ul>
      {quick.error && <p role="alert" className="mt-2 text-sm font-semibold text-danger"><ErrorText>{quick.error}</ErrorText></p>}
    </div>
  );
}
