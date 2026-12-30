import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ColumnChart } from "@/components/charts/column-chart";
import { EntryDays } from "@/components/entry/entry-list";
import { ArrowLeftIcon, CaretLeftIcon, CaretRightIcon } from "@/components/icons";
import { MonthNav } from "@/components/month-nav";
import { Empty, Meter, Money, PageSkeleton, Panel, WalletBadge } from "@/components/ui/basics";
import { EditWallet, PayInvoice, TransferButton, WalletMenu } from "@/components/wallets/actions";
import { INVOICE_STATUS_LABEL, invoicePeriod, openInvoiceMonth } from "@/domain/cards";
import { addDays, firstDay, formatDate, isMonthKey, lastDay, monthName, monthRange, monthShort, relativeDay, shiftMonth } from "@/domain/dates";
import { tally } from "@/domain/ledger";
import { sum } from "@/domain/money";
import { capitalize } from "@/domain/text";
import { WALLET_KIND_LABEL } from "@/domain/types";
import { getNames, getWallets, monthParam, one } from "@/server/page";
import { listInvestmentMoves } from "@/server/services/investments";
import { loadLedger, loadMonth } from "@/server/services/ledger";
import { listTransfers } from "@/server/services/transactions";
import { listInvoices, listWallets, type WalletView } from "@/server/services/wallets";
import { getCtx } from "@/server/session";

type Props = PageProps<"/contas/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: (await getNames()).wallets[id] ?? "Conta não encontrada" };
}

export default function Page(props: Props) {
  return <Suspense fallback={<PageSkeleton />}><Content {...props} /></Suspense>;
}

async function Content({ params, searchParams }: Props) {
  const ctx = await getCtx();
  const { id } = await params;
  const wallet = (await listWallets(ctx, { archived: true })).find((w) => w.id === id);
  if (!wallet) notFound();
  const query = await searchParams;
  return (
    <>
      <Link href="/contas" className="link tap mb-3 inline-flex items-center gap-1.5 text-sm"><ArrowLeftIcon size={15} aria-hidden />Contas e cartões</Link>
      {wallet.card ? <Card wallet={wallet} month={one(query.fatura)} /> : <Account wallet={wallet} month={one(query.mes)} />}
    </>
  );
}

const Title = ({ wallet }: { wallet: WalletView }) => (
  <div className="flex min-w-0 items-center gap-3">
    <WalletBadge wallet={wallet} />
    <h1 className="name text-2xl">{wallet.name}</h1>
  </div>
);

async function Account({ wallet, month: param }: { wallet: WalletView; month?: string }) {
  const ctx = await getCtx();
  const { today } = ctx;
  const month = monthParam(param, today);
  const period = { walletId: wallet.id, from: firstDay(month), to: lastDay(month) };
  const [names, ledger, transfers, moves] = await Promise.all([getNames(), loadMonth(ctx, month), listTransfers(ctx, period), listInvestmentMoves(ctx, period)]);
  const entries = ledger.filter((e) => e.walletId === wallet.id);
  // Só o que já mexeu no saldo: a transferência marcada para outro dia aparece na lista, mas ainda não soma.
  const total = (list: Array<{ amount: number; date: string }>) => sum(list.filter((x) => x.date <= today).map((x) => x.amount));
  const into = tally(entries, "income").done + total(transfers.filter((t) => t.toWalletId === wallet.id)) + total(moves.filter((m) => m.kind === "withdrawal"));
  const out = tally(entries, "expense").done + tally(entries, "investment").done + total(transfers.filter((t) => t.walletId === wallet.id)) + total(moves.filter((m) => m.kind === "deposit"));
  return (
    <>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Title wallet={wallet} />
        <div className="flex items-center gap-2"><TransferButton /><EditWallet wallet={wallet} label="Ajustar saldo" /><WalletMenu wallet={wallet} leave /></div>
      </header>
      <dl className="mb-6">
        <dt className="text-sm text-ink-2">Saldo hoje, {WALLET_KIND_LABEL[wallet.kind].toLowerCase()}</dt>
        <dd className="text-3xl"><Money value={wallet.balance} className={wallet.balance < 0 ? "text-danger" : ""} /></dd>
      </dl>
      <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <MonthNav month={month} today={today} path={`/contas/${wallet.id}`} />
          <p className="flex flex-wrap gap-x-5 text-ink-2"><span>Entrou <Money value={into} className="text-ink" /></span><span>Saiu <Money value={out} className="text-ink" /></span></p>
        </div>
        {entries.length + transfers.length + moves.length === 0 ? <Empty title={`Nada nesta conta em ${monthName(month, today)}`} /> : <EntryDays inWallet entries={entries} transfers={transfers} moves={moves} names={names} today={today} />}
      </Panel>
    </>
  );
}

async function Card({ wallet, month: param }: { wallet: WalletView; month?: string }) {
  const ctx = await getCtx();
  const { today } = ctx;
  const cycle = wallet.card!;
  const open = openInvoiceMonth(today, cycle);
  const [names, invoices, wallets, transfers] = await Promise.all([getNames(), listInvoices(ctx, { id: wallet.id, cycle }), getWallets(), listTransfers(ctx, { walletId: wallet.id })]);
  const month = param && isMonthKey(param) ? param : (invoices.find((i) => i.left > 0)?.period.month ?? open);
  const period = invoicePeriod(month, cycle);
  const invoice = invoices.find((i) => i.period.month === month);
  // A pessoa pode ter jogado a compra para a fatura vizinha, por isso a folga nas datas.
  const entries = (await loadLedger(ctx, addDays(period.opensOn, -62), addDays(period.closesOn, 62))).filter((e) => e.walletId === wallet.id && e.invoiceMonth === month);
  const expected = sum(entries.filter((e) => !e.transactionId).map((e) => e.amount));
  const payments = transfers.filter((t) => t.invoiceMonth === month);
  const payer = wallets.find((w) => w.kind === "checking")?.id ?? null;
  const used = -wallet.balance;
  const limit = wallet.creditLimit;

  const first = [shiftMonth(open, -5), invoices[0]?.period.month ?? open].sort().at(-1)!;
  const months = monthRange(first, 12);
  const totals = new Map(invoices.map((i) => [i.period.month, i.total]));
  const name = capitalize(monthName(month, today));
  const link = (target: string) => `/contas/${wallet.id}?fatura=${target}`;
  const arrow = "grid size-11 place-items-center rounded-control text-ink-2 hover:bg-well hover:text-ink md:pointer-fine:size-9";

  return (
    <>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Title wallet={wallet} />
        <div className="flex items-center gap-2"><EditWallet wallet={wallet} label="Editar cartão" /><WalletMenu wallet={wallet} leave /></div>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel>
          <div className="flex items-center gap-1">
            <h2 className="mr-1 text-xl">Fatura de {name.toLowerCase()}</h2>
            <Link href={link(shiftMonth(month, -1))} scroll={false} aria-label="Fatura anterior" className={arrow}><CaretLeftIcon size={20} /></Link>
            <Link href={link(shiftMonth(month, 1))} scroll={false} aria-label="Próxima fatura" className={arrow}><CaretRightIcon size={20} /></Link>
          </div>
          <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-3xl"><Money value={invoice?.total ?? 0} /></p>
              <p className="mt-1 text-ink-2">
                <strong className="text-ink">{INVOICE_STATUS_LABEL[invoice?.status ?? (month > open ? "future" : month === open ? "open" : "empty")]}</strong>. {period.closesOn <= today ? "Fechou" : "Fecha"} em {formatDate(period.closesOn)}, {period.dueOn < today ? "venceu" : "vence"} {relativeDay(period.dueOn, today)}.
              </p>
              {invoice && invoice.paid > 0 && <p className="mt-1 text-ink-2">Pago <Money value={invoice.paid} className="text-ink" />{invoice.left > 0 && <>, faltam <Money value={invoice.left} className="text-ink" /></>}</p>}
              {expected > 0 && <p className="mt-1 text-ink-2">Ainda devem entrar <Money value={expected} className="text-ink" /> de gastos fixos.</p>}
            </div>
            {invoice && invoice.left > 0 && <PayInvoice cardId={wallet.id} amount={invoice.left} month={month} from={payer} />}
          </div>
          {entries.length + payments.length === 0 ? <Empty title="Nenhuma compra nesta fatura" /> : <EntryDays inWallet entries={entries} transfers={payments} names={names} today={today} />}
        </Panel>
        <div className="space-y-5">
          <Panel title="Limite">
            {limit ? (
              <>
                <Meter value={used / limit} over={used > limit} note={wallet.color} label="Limite usado" />
                <dl className="mt-3 space-y-1.5">
                  <div className="flex justify-between gap-4"><dt className="text-ink-2">Usado, com as parcelas</dt><dd><Money value={used} /></dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-ink-2">Livre</dt><dd><Money value={limit - used} className={used > limit ? "text-danger" : ""} /></dd></div>
                  <div className="flex justify-between gap-4 border-t border-line pt-1.5"><dt className="text-ink-2">Total</dt><dd><Money value={limit} /></dd></div>
                </dl>
              </>
            ) : <EditWallet wallet={wallet} label="Informar o limite" />}
          </Panel>
          {invoices.length > 0 && (
            <Panel title="Faturas">
              <ColumnChart
                label="Total de cada fatura" tableHead="Vencimento" height={190} titles={months.map((m) => capitalize(monthName(m, today)))} ticks={months.map(monthShort)}
                highlight={months.indexOf(month)} fadeFrom={months.findIndex((m) => m > open)} series={[{ name: "Fatura", ink: "garoupa", values: months.map((m) => totals.get(m) ?? 0) }]}
              />
              <p className="mt-2 text-sm text-ink-2">As mais claras ainda não abriram: são só as parcelas que já existem.</p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
