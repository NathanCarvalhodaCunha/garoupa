"use client";

import { useState } from "react";
import { toast } from "sonner";
import { diffDays, formatDate, shortDay } from "@/domain/dates";
import { describeTerms, INVESTMENT_KIND_LABEL, investmentClass, type InvestmentEntryKind } from "@/domain/investments";
import { formatMoney } from "@/domain/money";
import { deleteInvestment, deleteInvestmentEntry } from "@/server/actions/finance";
import type { InvestmentView } from "@/server/services/investments";
import type { WalletView } from "@/server/services/wallets";
import { CaretDownIcon, ChartLineUpIcon, PencilSimpleIcon, PlusIcon, TrashIcon, VaultIcon } from "../icons";
import { Amount, Badge, cx } from "../ui/basics";
import { Button, IconButton } from "../ui/controls";
import { Confirm, Dialog, Menu } from "../ui/overlays";
import { useRun } from "../use-save";
import { InvestmentEntryForm, InvestmentForm } from "./forms";

export function NewInvestment({ accounts, today, look }: { accounts: WalletView[]; today: string; look?: "primary" | "quiet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} onClick={() => setOpen(true)}><PlusIcon size={17} weight="bold" aria-hidden />Novo investimento</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Novo investimento"><InvestmentForm accounts={accounts} today={today} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

const ENTRY: Record<InvestmentEntryKind, string> = { deposit: "Aplicou", withdrawal: "Resgatou", valuation: "Valor informado" };
const TITLE: Record<InvestmentEntryKind, (name: string) => string> = { deposit: (n) => `Aplicar em ${n}`, withdrawal: (n) => `Resgatar de ${n}`, valuation: (n) => `Quanto vale ${n}?` };

export function Positions({ items, accounts, today }: { items: InvestmentView[]; accounts: WalletView[]; today: string }) {
  return <ul className="divide-y divide-line">{items.map((item) => <Row key={item.id} item={item} accounts={accounts} today={today} />)}</ul>;
}

function Row({ item, accounts, today }: { item: InvestmentView; accounts: WalletView[]; today: string }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<InvestmentEntryKind | "edit" | "remove" | null>(null);
  const { run, pending } = useRun();
  const close = () => setOpen(null);
  const { position, indexer } = item;
  const manual = indexer === "manual";
  const stale = manual && (!item.valuedOn || diffDays(item.valuedOn, today) > 30);
  const gain = position.net - position.invested;
  const maturity = item.maturity ? (item.maturity <= today ? `venceu em ${formatDate(item.maturity)}` : `vence em ${formatDate(item.maturity)}`) : null;
  const about = [INVESTMENT_KIND_LABEL[item.kind], describeTerms(item), item.institution].filter(Boolean).join(", ");
  const kind = open === "deposit" || open === "withdrawal" || open === "valuation" ? open : null;

  return (
    <li className="py-3">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left">
          <span className="max-sm:hidden"><Badge icon={item.kind === "savings" ? VaultIcon : ChartLineUpIcon} note={investmentClass(item.kind).note} /></span>
          {/* No celular os valores descem para uma linha própria; nome e detalhes ficam com a largura toda. */}
          <span className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <span className="name col-span-2 font-semibold sm:col-span-1">{item.name}</span>
            <span className="name col-span-2 text-sm text-ink-2 sm:col-span-1 sm:row-start-2">{about}</span>
            <span className="fig col max-sm:mt-1 sm:col-start-2 sm:row-start-1 sm:text-right">{formatMoney(position.net)}</span>
            <span className={cx("col text-sm sm:col-start-2 sm:row-start-2 sm:text-right", gain < 0 ? "font-semibold text-danger" : "text-ink-2")}>{gain >= 0 ? "rendeu" : "perdeu"} <Amount value={Math.abs(gain)} /></span>
          </span>
          <CaretDownIcon size={16} aria-hidden className={cx("shrink-0 text-ink-2 transition-transform duration-150", expanded && "rotate-180")} />
        </button>
        <Menu
          label={`Opções de ${item.name}`}
          items={[
            { label: "Editar", icon: PencilSimpleIcon, onSelect: () => setOpen("edit") },
            "separator",
            { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setOpen("remove") },
          ]}
        />
      </div>
      {stale && <p className="mt-1.5 pl-12 text-sm">{item.valuedOn ? `Valor informado em ${formatDate(item.valuedOn)}.` : "Você ainda não disse quanto vale hoje."} <button type="button" className="link" onClick={() => setOpen("valuation")}>Atualizar</button></p>}
      {expanded && (
        <div className="mt-3 md:pl-12">
          <div>
            <dl className="max-w-md space-y-1.5">
              <Line label="Aplicado" value={position.invested} />
              <Line label={position.gain >= 0 ? "Rendimento" : "Perda"} value={position.gain} />
              {position.iof > 0 && <Line label="IOF, até completar 30 dias" value={-position.iof} />}
              {position.taxKnown && <Line label={position.tax > 0 ? "Imposto de renda se resgatar hoje" : "Imposto de renda"} value={-position.tax} />}
              <div className="border-t border-line pt-1.5"><Line label={position.taxKnown ? "Cai na conta" : "Vale hoje"} value={position.net} strong /></div>
              {!position.taxKnown && <p className="text-sm text-ink-2">Sem contar imposto: neste tipo ele depende de quanto você vende no mês.</p>}
              {maturity && <p className="text-sm text-ink-2">Este investimento {maturity}.</p>}
            </dl>
            <details className="mt-3 max-w-md">
              <summary className="w-fit rounded-control py-1 text-sm font-semibold">Movimentos ({item.entries.length})</summary>
              <ul>
                {item.entries.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-2 border-t border-line text-sm">
                    <span className="flex-1">{ENTRY[entry.kind]}, <span className="text-ink-2">{shortDay(entry.date, today)}</span></span>
                    <span className="fig col">{formatMoney(entry.amount)}</span>
                    <IconButton label="Excluir movimento" disabled={pending} onClick={() => run(() => deleteInvestmentEntry({ id: entry.id }), () => toast("Movimento excluído"))}><TrashIcon size={16} /></IconButton>
                  </li>
                ))}
              </ul>
            </details>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setOpen("deposit")}>Aplicar mais</Button>
            {position.gross > 0 && <Button size="sm" look="quiet" onClick={() => setOpen("withdrawal")}>Resgatar</Button>}
            {manual && <Button size="sm" look="quiet" onClick={() => setOpen("valuation")}>Atualizar valor</Button>}
          </div>
        </div>
      )}

      <Dialog open={kind !== null} onOpenChange={close} title={kind ? TITLE[kind](item.name) : ""}>{kind && <InvestmentEntryForm key={kind} item={item} kind={kind} accounts={accounts} today={today} onDone={close} />}</Dialog>
      <Dialog open={open === "edit"} onOpenChange={close} title="Editar investimento"><InvestmentForm item={item} accounts={accounts} today={today} onDone={close} /></Dialog>
      <Confirm
        open={open === "remove"} onOpenChange={close} title={`Excluir ${item.name}?`} action="Excluir investimento" pending={pending}
        onConfirm={() => run(() => deleteInvestment({ id: item.id }), () => { close(); toast("Investimento excluído"); })}
      >
        <p>Some junto com as aplicações, os resgates e os fixos dele, e os saldos das contas voltam ao que eram. Se você só tirou o dinheiro, anote um resgate.</p>
      </Confirm>
    </li>
  );
}

const Line = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => (
  <div className="flex justify-between gap-4"><dt className={strong ? "font-semibold" : "text-ink-2"}>{label}</dt><dd className="fig col">{formatMoney(value)}</dd></div>
);
