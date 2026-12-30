import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Amount, Empty, Meter, Money, PageHeader, PageSkeleton, Panel, WalletBadge } from "@/components/ui/basics";
import { EditWallet, NewWallet, PayInvoice, RestoreWallet, TransferButton, WalletMenu } from "@/components/wallets/actions";
import { INVOICE_STATUS_LABEL, openInvoiceMonth } from "@/domain/cards";
import { relativeDay } from "@/domain/dates";
import { sum } from "@/domain/money";
import { WALLET_KIND_LABEL } from "@/domain/types";
import { getWallets } from "@/server/page";
import { listInvoices, listWallets } from "@/server/services/wallets";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Contas e cartões" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const ctx = await getCtx();
  const { today } = ctx;
  const [wallets, all] = await Promise.all([getWallets(), listWallets(ctx, { archived: true })]);
  const accounts = wallets.filter((w) => !w.card);
  const cards = await Promise.all(wallets.filter((w) => w.card).map(async (card) => {
    const invoices = await listInvoices(ctx, { id: card.id, cycle: card.card! });
    const open = openInvoiceMonth(today, card.card!);
    const current = invoices.find((i) => i.left > 0) ?? invoices.find((i) => i.period.month === open) ?? null;
    return { card, current, due: sum(invoices.filter((i) => i.period.month <= open).map((i) => i.left)) };
  }));
  const archived = all.filter((w) => w.archived);
  const total = sum(accounts.map((w) => w.balance));
  const due = sum(cards.map((c) => c.due));
  const payer = accounts.find((w) => w.kind === "checking")?.id ?? accounts[0]?.id ?? null;

  return (
    <>
      <PageHeader mark="criar-contas" title="Contas e cartões"><TransferButton /><NewWallet kind="credit_card" label="Novo cartão" look="quiet" /><NewWallet look="quiet" /></PageHeader>
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
        <div><dt className="text-sm text-ink-2">Saldo nas contas</dt><dd className="text-2xl"><Money value={total} /></dd></div>
        {due > 0 && <div><dt className="text-sm text-ink-2">Faturas até agora</dt><dd className="text-2xl"><Money value={due} /></dd></div>}
        {due > 0 && <div><dt className="text-sm text-ink-2">Sobra depois das faturas</dt><dd className="text-2xl"><Money value={total - due} className={total < due ? "text-danger" : ""} /></dd></div>}
      </dl>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel mark="contas" title="Contas">
          {accounts.length === 0 ? <Empty title="Nenhuma conta" action={<NewWallet look="quiet" label="Criar conta" />}>Crie ao menos uma para lançar receitas e gastos.</Empty> : (
            <ul className="divide-y divide-line">
              {accounts.map((w) => (
                <li key={w.id} className="flex items-center gap-1">
                  <Link href={`/contas/${w.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-control py-2.5">
                    <WalletBadge wallet={w} />
                    <span className="min-w-0 flex-1"><span className="name font-semibold">{w.name}</span><span className="block text-sm text-ink-2">{WALLET_KIND_LABEL[w.kind]}</span></span>
                    <Money value={w.balance} className={w.balance < 0 ? "text-danger" : ""} />
                  </Link>
                  <WalletMenu wallet={w} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-5">
          {cards.length === 0 && <Panel mark="cartoes" title="Cartões"><Empty title="Nenhum cartão" action={<NewWallet kind="credit_card" look="quiet" label="Adicionar cartão" />}>Com o dia de fechamento e o de vencimento, cada compra vai sozinha para a fatura certa.</Empty></Panel>}
          {cards.map(({ card, current }, index) => {
            const used = -card.balance;
            const limit = card.creditLimit;
            return (
              <Panel key={card.id} mark={index === 0 ? "cartoes" : undefined}>
                <div className="flex items-center gap-3">
                  <WalletBadge wallet={card} />
                  <h2 className="min-w-0 flex-1 text-lg"><Link href={`/contas/${card.id}`} className="tap inline-block max-w-full hover:underline"><span className="name">{card.name}</span></Link></h2>
                  <WalletMenu wallet={card} />
                </div>
                {current ? (
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-sm text-ink-2">Fatura {INVOICE_STATUS_LABEL[current.status].toLowerCase()}, {current.period.dueOn < today ? "venceu" : "vence"} {relativeDay(current.period.dueOn, today)}</p>
                      <p className="text-2xl"><Money value={current.left} /></p>
                      {current.status === "open" && <p className="text-sm text-ink-2">Fecha {relativeDay(current.period.closesOn, today)}</p>}
                    </div>
                    <div className="flex gap-2">
                      {current.left > 0 && <PayInvoice small cardId={card.id} amount={current.left} month={current.period.month} from={payer} />}
                      <Link href={`/contas/${card.id}`} className="link tap self-center px-1 text-sm">Ver faturas</Link>
                    </div>
                  </div>
                ) : <p className="mt-3 text-ink-2">Nenhuma compra ainda.</p>}
                {limit ? (
                  <div className="mt-4">
                    <Meter value={used / limit} over={used > limit} note={card.color} label={`Limite usado do ${card.name}`} />
                    <p className="mt-1.5 flex justify-between gap-4 text-sm text-ink-2"><span>Usado <Money value={used} className="text-ink" /></span><span>{used > limit ? <>Passou <Amount value={used - limit} /></> : <>Livre <Money value={limit - used} className="text-ink" /></>}</span></p>
                  </div>
                ) : <div className="mt-3"><EditWallet wallet={card} label="Informar o limite" /></div>}
              </Panel>
            );
          })}
        </div>
      </div>

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="w-fit rounded-control py-1 text-ink-2">Arquivadas ({archived.length})</summary>
          <ul className="mt-2 max-w-xl divide-y divide-line rounded-panel bg-surface px-4">
            {archived.map((w) => <li key={w.id} className="flex items-center gap-3 py-2.5"><WalletBadge wallet={w} /><span className="name min-w-0 flex-1">{w.name}</span><RestoreWallet id={w.id} name={w.name} /></li>)}
          </ul>
        </details>
      )}
    </>
  );
}
