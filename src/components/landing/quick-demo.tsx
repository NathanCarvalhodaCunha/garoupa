"use client";

import { useState } from "react";
import { DEFAULT_CATEGORIES, suggestCategory } from "@/domain/categories";
import { relativeDay, todayIn } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { completeEntry, parseQuickEntry, type QuickWallet } from "@/domain/quick-entry";
import { FREQUENCY_LABEL } from "@/domain/recurrence";
import { capitalize } from "@/domain/text";
import { METHOD_LABEL } from "@/domain/types";
import { CategoryBadge, cx } from "../ui/basics";
import { TODAY } from "./example";

const WALLETS: QuickWallet[] = [
  { id: "conta", name: "Conta principal", kind: "checking" },
  { id: "cartao", name: "Cartão", kind: "credit_card" },
  { id: "carteira", name: "Carteira", kind: "cash" },
];
const CATEGORIES = DEFAULT_CATEGORIES.map((c) => ({ ...c, id: c.slug }));
const EXAMPLES = ["mercado 84,90 ontem no débito", "tênis 360 em 6x", "recebi 1200 freela dia 5", "aluguel 1450 todo mês dia 10"];
const NOTHING_LEARNED = new Map<string, string>();

/** O mesmo leitor de frases do sistema, para experimentar sem ter conta. */
export function QuickDemo() {
  const [text, setText] = useState(EXAMPLES[0]);
  // A página é gerada antes da visita: a data de verdade só entra quando a pessoa mexe.
  const [today, setToday] = useState(TODAY);
  const write = (next: string) => { setToday(todayIn("America/Sao_Paulo")); setText(next); };

  const parsed = parseQuickEntry(text, { today, wallets: WALLETS });
  const { walletId, method } = completeEntry(parsed, WALLETS);
  const category = CATEGORIES.find((c) => c.id === suggestCategory(parsed.description, parsed.kind, CATEGORIES, NOTHING_LEARNED));
  const { amount, installments, frequency } = parsed;
  const facts: Array<[string, string]> = [
    ["Categoria", category?.name ?? "Você escolhe"],
    ["Quando", frequency ? `${FREQUENCY_LABEL[frequency]}, a partir de ${relativeDay(parsed.date, today)}` : capitalize(relativeDay(parsed.date, today))],
    ["Onde", walletId === "cartao" ? "Cartão" : `${METHOD_LABEL[method]}, ${WALLETS.find((w) => w.id === walletId)?.name}`],
    ...(installments > 1 && amount ? [["Parcelas", `${installments} de ${formatMoney(Math.round(amount / installments))}`] as [string, string]] : []),
  ];

  return (
    <div className="grid gap-5 lg:gap-6">
      <div>
        <label htmlFor="demo-frase" className="font-semibold text-ink-2">Experimente escrever um gasto</label>
        <input
          id="demo-frase" aria-describedby="demo-lida" autoComplete="off" spellCheck={false}
          className="w-full border-b-2 border-line-strong bg-transparent py-2 text-[clamp(1.35rem,1rem+2vw,2.4375rem)] font-semibold tracking-[-0.01em] outline-none focus-visible:border-accent"
          value={text} onChange={(event) => write(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" aria-pressed={example === text} onClick={() => write(example)} className={cx("min-h-11 rounded-control md:pointer-fine:min-h-10 px-3 text-left text-sm transition-colors duration-150", example === text ? "bg-ink text-page" : "bg-well text-ink-2 hover:text-ink")}>{example}</button>
        ))}
      </div>
      <div id="demo-lida" aria-live="polite" className="mt-2 min-h-44 sm:min-h-32">
        {amount === null ? <p className="text-ink-2">Falta o valor. Por exemplo: padaria 12,50.</p> : (
          <>
            <p className="flex items-center gap-4">
              <CategoryBadge category={category} />
              <span className="min-w-0 flex-1 truncate text-lg font-semibold">{parsed.description || category?.name || (parsed.kind === "income" ? "Receita" : "Gasto")}</span>
              <span className={cx("fig text-xl", parsed.kind === "income" && "text-good")}>{formatMoney(parsed.kind === "income" ? amount : -amount, { sign: true })}</span>
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
              {facts.map(([name, value]) => <div key={name}><dt className="text-sm text-ink-2">{name}</dt><dd className="font-semibold">{value}</dd></div>)}
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
