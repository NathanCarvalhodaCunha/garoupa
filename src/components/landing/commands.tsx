"use client";

import { Fragment, useRef, useState } from "react";

const LABEL = { idle: "Copiar comandos", copied: "Copiado", selected: "Texto selecionado, agora copie" };

/** Os comandos de verdade, prontos para copiar. */
export function Commands({ lines }: { lines: string[] }) {
  const text = useRef<HTMLElement>(null);
  const [state, setState] = useState<keyof typeof LABEL>("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setState("copied");
    } catch {
      // O navegador não deixou copiar sozinho: deixa o texto marcado para a pessoa copiar.
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
      setState("selected");
    }
    setTimeout(() => setState("idle"), 3000);
  };
  return (
    <div className="flex min-w-0 flex-col gap-6 self-start rounded-panel border border-white/20 bg-black/25 p-5 sm:p-7">
      <pre className="text-[clamp(0.95rem,0.8rem+0.6vw,1.2rem)] leading-snug whitespace-normal">
        <code ref={text} className="block space-y-3">
          {lines.map((line) => (
            // Um endereço comprido só quebra depois de uma barra, e o recuo mostra que ainda é o mesmo comando.
            <span key={line} className="block pl-[2ch] -indent-[2ch] wrap-anywhere">
              {line.split(/(?<=[a-z]\/)/).map((part) => <Fragment key={part}>{part}<wbr /></Fragment>)}
            </span>
          ))}
        </code>
      </pre>
      <p className="border-t border-white/20 pt-5 text-[#a9c1cb]">Depois é só abrir localhost:3000 no navegador e criar a sua conta.</p>
      <button type="button" onClick={copy} className="min-h-11 self-start rounded-control border border-white/40 px-4 font-semibold transition-colors duration-150 hover:bg-white/10" aria-live="polite">{LABEL[state]}</button>
    </div>
  );
}
