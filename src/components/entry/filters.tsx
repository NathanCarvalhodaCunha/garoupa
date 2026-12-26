"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { MagnifyingGlassIcon } from "../icons";
import { cx } from "../ui/basics";
import { Input, Select } from "../ui/controls";

export interface FilterValues {
  busca?: string;
  tipo?: string;
  categoria?: string;
  conta?: string;
  situacao?: string;
  mes?: string;
}

/** Os filtros moram no endereço: dá para voltar, atualizar e guardar nos favoritos. */
export function Filters({ values, categories, wallets, children }: {
  values: FilterValues;
  categories: Array<{ id: string; name: string; kind: string }>;
  wallets: Array<{ id: string; name: string }>;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [text, setText] = useState(values.busca ?? "");
  const [seen, setSeen] = useState(values.busca);
  const [sent, setSent] = useState(values.busca);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Mudou por fora (link, botão voltar): o campo acompanha. Mudou por aqui: não atropela quem digita.
  if (values.busca !== seen) {
    setSeen(values.busca);
    if (values.busca !== sent) setText(values.busca ?? "");
  }

  const go = (patch: FilterValues) => {
    clearTimeout(timer.current);
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...values, busca: text.trim(), ...patch })) if (value) next.set(key, value);
    setSent(next.get("busca") ?? undefined);
    start(() => router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false }));
  };
  const active = Boolean(values.busca || values.tipo || values.categoria || values.conta || values.situacao);
  const kind = values.tipo === "gastos" ? "expense" : values.tipo === "receitas" ? "income" : null;
  const group = (which: string, label: string) => {
    const list = categories.filter((c) => c.kind === which);
    return list.length > 0 && <optgroup label={label}>{list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>;
  };

  return (
    <>
      <form role="search" data-tutorial="filtros" className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]" onSubmit={(event) => { event.preventDefault(); go({}); }}>
        <div className="relative col-span-2 md:col-span-4 xl:col-span-1">
          <MagnifyingGlassIcon size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-2" aria-hidden />
          <Input
            type="search" aria-label="Buscar em todos os meses" placeholder="Buscar em todos os meses" enterKeyHint="search" className="pl-9.5!" value={text}
            onChange={(event) => {
              const value = event.target.value;
              setText(value);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => go({ busca: value.trim() }), 350);
            }}
          />
        </div>
        <Select aria-label="Tipo" value={values.tipo ?? ""} onChange={(event) => go({ tipo: event.target.value, categoria: undefined })}>
          <option value="">Todo tipo</option>
          <option value="gastos">Gastos</option>
          <option value="receitas">Receitas</option>
          <option value="transferencias">Transferências</option>
        </Select>
        <Select aria-label="Categoria" value={values.categoria ?? ""} disabled={values.tipo === "transferencias"} onChange={(event) => go({ categoria: event.target.value })}>
          <option value="">Toda categoria</option>
          {kind !== "income" && group("expense", "Gastos")}
          {kind !== "expense" && group("income", "Receitas")}
          <option value="sem">Sem categoria</option>
        </Select>
        <Select aria-label="Conta" value={values.conta ?? ""} onChange={(event) => go({ conta: event.target.value })}>
          <option value="">Toda conta</option>
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <Select aria-label="Situação" value={values.situacao ?? ""} onChange={(event) => go({ situacao: event.target.value })}>
          <option value="">Toda situação</option>
          <option value="pendentes">Só pendentes</option>
        </Select>
      </form>
      <div aria-busy={pending} className={cx("transition-opacity duration-150", pending && "opacity-55")}>
        {active && (
          <button type="button" className="link tap mb-4 text-sm" onClick={() => { setText(""); go({ busca: undefined, tipo: undefined, categoria: undefined, conta: undefined, situacao: undefined }); }}>
            Limpar filtros
          </button>
        )}
        {children}
      </div>
    </>
  );
}
