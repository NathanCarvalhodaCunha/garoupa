"use client";

import { useRouter } from "next/navigation";
import { formatDayMonth, relativeDay, shortDay } from "@/domain/dates";
import { groupBy } from "@/domain/group";
import { formatMoney, sum } from "@/domain/money";
import { capitalize } from "@/domain/text";
import { METHOD_LABEL, type LedgerEntry, type Note } from "@/domain/types";
import type { InvestmentMove } from "@/server/services/investments";
import type { TransferView } from "@/server/services/transactions";
import { ArrowsLeftRightIcon, ArrowUUpLeftIcon, ChartLineUpIcon, CheckIcon, InfoIcon, PencilSimpleIcon, RepeatIcon, SkipForwardIcon, TrashIcon } from "../icons";
import { CategoryBadge, cx, InvestmentBadge } from "../ui/basics";
import { Button } from "../ui/controls";
import { Menu, type MenuItem } from "../ui/overlays";
import { openWindow } from "./store";
import { useEntryActions } from "./use-entry-actions";

export interface Names {
  categories: Record<string, { name: string; icon: string; color: Note }>;
  wallets: Record<string, string>;
}

export function EntryRow({ entry, names, today, showDate, inWallet }: {
  entry: LedgerEntry; names: Names; today: string; showDate?: boolean;
  /** Na página do cartão, o nome dele em cada linha seria repetição. */
  inWallet?: boolean;
}) {
  const router = useRouter();
  const actions = useEntryActions();
  const category = entry.categoryId ? names.categories[entry.categoryId] : null;
  const invests = entry.kind === "investment";
  const pending = entry.status === "pending";
  const late = pending && !entry.onCard && entry.date < today;
  const due = pending && (entry.date <= today || !entry.onCard) && !(entry.onCard && entry.transactionId);
  const id = entry.transactionId;
  const applied = entry.depositId !== null;
  // A aplicação não se edita aqui: quem cuida dela é a tela de Investimentos.
  const open = () => (applied ? router.push("/investimentos") : openWindow(id ? { type: "edit", entry } : { type: "pay", entry }));

  const items: MenuItem[] = [];
  if (id) items.push({ label: "Editar", icon: PencilSimpleIcon, onSelect: open });
  if (!id && !applied) items.push({ label: "Confirmar com outro valor", icon: PencilSimpleIcon, onSelect: open });
  if (!id && !applied) items.push({ label: "Pular desta vez", icon: SkipForwardIcon, onSelect: () => actions.skip(entry) });
  if (applied || (id && !pending && (!entry.onCard || entry.recurringId))) items.push({ label: "Voltar para pendente", icon: ArrowUUpLeftIcon, onSelect: () => actions.reopen(entry) });
  if (applied) items.push({ label: "Ver em Investimentos", icon: ChartLineUpIcon, onSelect: open });
  if (entry.recurringId) items.push({ label: "Ver em Fixos", icon: RepeatIcon, onSelect: () => router.push("/fixos") });
  if (id) {
    items.push("separator");
    if (entry.installment) {
      items.push({ label: "Excluir esta parcela", icon: TrashIcon, danger: true, onSelect: () => actions.remove(entry) });
      items.push({ label: "Excluir desta em diante", icon: TrashIcon, danger: true, onSelect: () => actions.remove(entry, "following") });
      items.push({ label: "Excluir a compra toda", icon: TrashIcon, danger: true, onSelect: () => actions.remove(entry, "all") });
    } else items.push({ label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => actions.remove(entry) });
  }

  const details = [
    // Na lista curta o ícone já diz a categoria.
    !showDate && (invests ? "Investimento" : (category?.name ?? "Sem categoria")),
    entry.installment && `parcela ${entry.installment.number} de ${entry.installment.count}`,
    entry.onCard ? !inWallet && names.wallets[entry.walletId] : !showDate && !invests && METHOD_LABEL[entry.method].toLowerCase(),
  ].filter(Boolean).join(", ");

  const settle = entry.onCard ? "Confirmar" : invests ? "Apliquei" : entry.kind === "income" ? "Recebi" : "Paguei";
  // Receita não vence, e "venceu" confundiria com o vencimento do próprio investimento.
  const missed = entry.kind === "expense" ? "venceu" : "era para";
  return (
    <li className="@container">
      <div className={cx("flex items-center gap-1 py-2.5 transition-opacity sm:gap-2", actions.pending && "opacity-50")}>
        <button
          type="button"
          onClick={open}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left"
        >
          {invests ? <InvestmentBadge /> : <CategoryBadge category={category} />}
          <span className="min-w-0 flex-1">
            {/* Com o botão ao lado sobra pouco espaço: no celular o valor desce para o nome não virar uma coluna de palavras. */}
            <span className={cx("name-row", due && "@max-[30rem]:[&>:first-child]:w-max")}>
              <span className="flex items-center gap-1.5">
                <span className="name font-semibold">{entry.description}</span>
                {entry.recurringId && <RepeatIcon size={14} className="shrink-0 text-ink-2" aria-label="fixo" />}
                {entry.notes && <InfoIcon size={15} className="shrink-0 text-ink-2" aria-label={`Observação: ${entry.notes}`} />}
              </span>
              <span className={cx("fig col", entry.kind === "income" ? "text-accent" : "", pending && "opacity-70")}>
                {entry.kind === "income" ? "+" : ""}{formatMoney(entry.amount)}
              </span>
            </span>
            <span className="name text-sm text-ink-2">
              {showDate && <span className={cx(late && "font-semibold text-danger")}>{late ? `${missed} ${shortDay(entry.date, today)}` : shortDay(entry.date, today)}{details && ", "}</span>}
              {details}
            </span>
          </span>
        </button>
        {due && (
          <Button look="quiet" size="sm" pending={actions.pending} onClick={() => actions.pay(entry)} title={settle} className="shrink-0">
            <CheckIcon size={16} weight="bold" aria-hidden />
            {/* Vale a largura da lista, não a da tela: no painel ela é uma coluna estreita. */}
            <span className="@max-[30rem]:sr-only">{settle}</span>
          </Button>
        )}
        <Menu label={`Opções de ${entry.description}`} items={items} />
      </div>
    </li>
  );
}

export const EntryList = ({ entries, names, today, showDate }: { entries: LedgerEntry[]; names: Names; today: string; showDate?: boolean }) => (
  <ul className="divide-y divide-line">
    {entries.map((entry) => <EntryRow key={entry.key} entry={entry} names={names} today={today} showDate={showDate} />)}
  </ul>
);

/** Dinheiro que só mudou de lugar: não é gasto nem receita. */
export function TransferRow({ transfer, names }: { transfer: TransferView; names: Names }) {
  const actions = useEntryActions();
  const edit = () => openWindow({ type: "transfer", transfer });
  return (
    <li className={cx("flex items-center gap-1 py-2.5 transition-opacity sm:gap-2", actions.pending && "opacity-50")}>
      <button type="button" onClick={edit} className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-well text-ink-2 max-[22rem]:hidden"><ArrowsLeftRightIcon size={19} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="name-row">
            <span className="name font-semibold">{transfer.description}</span>
            <span className="fig col text-ink-2">{formatMoney(transfer.amount)}</span>
          </span>
          <span className="name text-sm text-ink-2">{transfer.invoiceMonth ? "Pagamento de fatura" : "Transferência"}, de {names.wallets[transfer.walletId]} para {names.wallets[transfer.toWalletId]}</span>
        </span>
      </button>
      <Menu
        label={`Opções de ${transfer.description}`}
        items={[{ label: "Editar", icon: PencilSimpleIcon, onSelect: edit }, "separator", { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => actions.removeById(transfer.id, "Transferência excluída") }]}
      />
    </li>
  );
}

/** Aplicação ou resgate avulso: mexe no saldo da conta, mas quem cuida dele é a tela de Investimentos. */
function MoveRow({ move }: { move: InvestmentMove }) {
  const router = useRouter();
  const open = () => router.push("/investimentos");
  return (
    <li className="flex items-center gap-1 py-2.5 sm:gap-2">
      <button type="button" onClick={open} className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left">
        <InvestmentBadge />
        <span className="min-w-0 flex-1">
          <span className="name-row">
            <span className="name font-semibold">{move.name}</span>
            <span className="fig col text-ink-2">{formatMoney(move.amount)}</span>
          </span>
          <span className="name text-sm text-ink-2">{move.kind === "deposit" ? "Aplicado neste investimento" : "Resgatado deste investimento"}</span>
        </span>
      </button>
      <Menu label={`Opções de ${move.name}`} items={[{ label: "Ver em Investimentos", icon: ChartLineUpIcon, onSelect: open }]} />
    </li>
  );
}

/** Lançamentos separados por dia, com o total gasto de cada um. */
export function EntryDays({ entries, transfers = [], moves = [], names, today, oldestFirst, inWallet }: {
  entries: LedgerEntry[]; transfers?: TransferView[]; moves?: InvestmentMove[]; names: Names; today: string; oldestFirst?: boolean; inWallet?: boolean;
}) {
  const byDay = groupBy(entries, (e) => e.date);
  const moved = groupBy(transfers, (t) => t.date);
  const invested = groupBy(moves, (m) => m.date);
  const dates = [...new Set([...byDay.keys(), ...moved.keys(), ...invested.keys()])].sort();
  if (!oldestFirst) dates.reverse();
  return (
    <div className="space-y-5">
      {dates.map((date, index) => {
        const list = byDay.get(date) ?? [];
        const expenses = list.filter((e) => e.kind === "expense");
        return (
          <section key={date} data-tutorial={index === 0 ? "lancamentos" : undefined}>
            <h3 className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-1.5 text-sm font-semibold">
              <span>{dayTitle(date, today)}</span>
              {expenses.length > 1 && <span className="font-normal text-ink-2"><span className="max-sm:sr-only">gastos de </span><span className="fig col">{formatMoney(sum(expenses.map((e) => e.amount)))}</span></span>}
            </h3>
            <ul className="divide-y divide-line">
              {list.map((entry) => <EntryRow key={entry.key} entry={entry} names={names} today={today} inWallet={inWallet} />)}
              {moved.get(date)?.map((transfer) => <TransferRow key={transfer.id} transfer={transfer} names={names} />)}
              {invested.get(date)?.map((move) => <MoveRow key={move.id} move={move} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function dayTitle(date: string, today: string): string {
  const near = capitalize(relativeDay(date, today));
  return near.includes(",") ? near : `${near}, ${formatDayMonth(date)}`;
}
