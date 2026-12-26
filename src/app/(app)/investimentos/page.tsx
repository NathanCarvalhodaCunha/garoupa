import type { Metadata } from "next";
import { Suspense } from "react";
import { ShareBars } from "@/components/charts/share-bars";
import { NewInvestment, Positions } from "@/components/investments/positions";
import { GrowthSimulator } from "@/components/investments/simulator";
import { Empty, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { firstDay, monthOf, shiftMonth } from "@/domain/dates";
import { INVESTMENT_CLASSES } from "@/domain/investments";
import { formatPercent, sum } from "@/domain/money";
import { getWallets } from "@/server/page";
import { listInvestments } from "@/server/services/investments";
import { referenceRates } from "@/server/services/rates";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Investimentos" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const ctx = await getCtx();
  const { today } = ctx;
  const [{ positions, ratesUpdated }, reference, wallets] = await Promise.all([listInvestments(ctx), referenceRates(ctx.db, today), getWallets()]);
  const accounts = wallets.filter((w) => !w.card);
  const net = sum(positions.map((p) => p.position.net));
  const invested = sum(positions.map((p) => p.position.invested));
  const items = INVESTMENT_CLASSES.map(({ key, name, note, kinds }) => ({
    key, name, note, value: sum(positions.filter((p) => (kinds as readonly string[]).includes(p.kind)).map((p) => p.position.net)),
  })).filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  // Média dos aportes dos últimos três meses fechados, para a simulação começar perto da realidade.
  const [from, until] = [firstDay(shiftMonth(monthOf(today), -3)), firstDay(monthOf(today))];
  const deposits = positions.flatMap((p) => p.entries).filter((e) => e.kind === "deposit" && e.date >= from && e.date < until);
  const usual = Math.round(sum(deposits.map((e) => e.amount)) / 3 / 1000) * 1000;
  const updated = ratesUpdated && reference.updated;

  return (
    <>
      <PageHeader title="Investimentos"><NewInvestment accounts={accounts} today={today} /></PageHeader>
      {positions.length > 0 && (
        <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
          <div><dt className="text-sm text-ink-2">Se resgatar tudo hoje</dt><dd className="text-2xl"><Money value={net} /></dd></div>
          <div><dt className="text-sm text-ink-2">Aplicado</dt><dd className="text-2xl"><Money value={invested} /></dd></div>
          <div><dt className="text-sm text-ink-2">{net >= invested ? "Rendeu, já sem imposto" : "Perdeu"}</dt><dd className="text-2xl"><Money value={Math.abs(net - invested)} /></dd></div>
        </dl>
      )}
      <div className="space-y-5">
        {positions.length === 0 ? (
          <Panel mark="investimentos"><Empty title="Nenhum investimento ainda" action={<NewInvestment accounts={accounts} today={today} look="quiet" />}>Anote um CDB, o Tesouro ou até a poupança. O rendimento é calculado todo dia com as taxas do Banco Central, já com imposto e IOF.</Empty></Panel>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel mark="investimentos" title="Seus investimentos"><Positions items={positions} accounts={accounts} today={today} /></Panel>
            <Panel title="Onde está">
              <ShareBars items={items} total={net} />
              <p className="mt-5 border-t border-line pt-4 text-sm text-ink-2">
                CDI hoje: {formatPercent(reference.cdi / 100, 2)} ao ano. Inflação em 12 meses: {formatPercent(reference.ipca / 100, 2)}. Poupança: {formatPercent(reference.savings / 100, 2)} ao ano.
                {" "}{updated ? "Dados do Banco Central." : "O Banco Central não respondeu agora; valem as últimas taxas recebidas."}
              </p>
            </Panel>
          </div>
        )}
        <Panel mark="futuro" title="Quanto pode virar"><GrowthSimulator cdi={reference.cdi} ipca={reference.ipca} savings={reference.savings} monthly={usual} /></Panel>
        <p className="text-sm text-ink-2">Estimativas para você se organizar, não recomendação de investimento.</p>
      </div>
    </>
  );
}
