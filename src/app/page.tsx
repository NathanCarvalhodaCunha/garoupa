import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { EngravingDefs, NOTE_HEIGHT, NOTE_WIDTH } from "@/components/brand/engraving";
import { Mark, Wordmark } from "@/components/brand/logo";
import { PlusIcon } from "@/components/icons";
import { Commands } from "@/components/landing/commands";
import { NoteDemo } from "@/components/landing/note-demo";
import { QuickDemo } from "@/components/landing/quick-demo";
import { CardScreen, GoalScreen, GrowthScreen, MonthScreen } from "@/components/landing/screens";
import { cx } from "@/components/ui/basics";
import { ButtonLink } from "@/components/ui/controls";
import { env } from "@/server/env";
import { getSession } from "@/server/session";
import { REPOSITORY } from "@/site";

export const metadata: Metadata = { title: { absolute: "Garoupa: controle financeiro pessoal de código aberto" }, alternates: { canonical: "/" } };

const WRAP = "mx-auto w-full max-w-[78rem] px-5 sm:px-8";

/** Quem já entrou vê o caminho para o painel; quem chega vê o cadastro. */
async function Enter({ nav }: { nav?: boolean }) {
  // Ao gerar o site não há visita e a espera termina aqui, antes da proteção da linha seguinte.
  await headers();
  // Com o banco fora do ar, a página inicial continua aberta, com os botões de quem chega.
  const session = await getSession().catch(() => null);
  if (session) return <ButtonLink href="/painel">{nav ? "Meu painel" : "Abrir meu painel"}</ButtonLink>;
  return <Doors nav={nav} open={env().CADASTROS !== "fechados"} />;
}

// No topo de um celular os dois não cabem ao lado da marca. Fica "Entrar"; "Criar conta" está logo abaixo, no começo da página.
const Doors = ({ nav, open = true }: { nav?: boolean; open?: boolean }) => (
  <>
    {nav && <ButtonLink look="plain" href="/entrar" className="max-[27rem]:-mr-4">Entrar</ButtonLink>}
    {open ? <ButtonLink href="/cadastrar" className={nav ? "max-[27rem]:hidden" : undefined}>Criar conta</ButtonLink> : !nav && <ButtonLink href="/entrar">Entrar</ButtonLink>}
  </>
);

const Access = ({ nav }: { nav?: boolean }) => <Suspense fallback={<Doors nav={nav} />}><Enter nav={nav} /></Suspense>;

function Section({ id, title, children, about, className }: { id?: string; title: string; about: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cx("scroll-mt-6 py-16 sm:py-24", className)}>
      <div className={WRAP}>
        <div className="mb-8 max-w-[46rem] sm:mb-12">
          <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">{title}</h2>
          <p className="mt-4 max-w-[58ch] text-lg text-ink-2">{about}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

const QUESTIONS: Array<[string, ReactNode]> = [
  ["Quanto custa?", "Nada. Não existe plano pago nem anúncio."],
  ["Ele se conecta ao meu banco?", "Não. Você anota os gastos ou importa o extrato em OFX ou CSV, que o próprio banco deixa baixar. Por isso o Garoupa nunca pede a senha do banco."],
  ["Quem consegue ver os meus dados?", "Dentro do sistema, só você. Quem administra o servidor tem acesso ao banco de dados, como em qualquer site. Se isso incomodar, rode o seu."],
  ["Funciona no celular?", "Sim, no navegador. Dá para pôr o ícone na tela inicial e abrir como um aplicativo."],
  ["E se eu quiser sair?", "Baixe tudo em CSV ou JSON e exclua a conta em Ajustes: os dados são apagados na hora. A cópia em JSON entra em outro Garoupa, como o do seu computador."],
];

export default function Page() {
  return (
    <div data-demo className="overflow-x-clip">
      <EngravingDefs />
      <a href="#conteudo" className="sr-only rounded-control bg-ink px-4 py-3 font-semibold text-page focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10">Pular para o conteúdo</a>
      <header className={cx(WRAP, "flex items-center gap-x-7 py-4")}>
        <Link href="/" aria-label="Garoupa, página inicial" className="rounded-control"><Wordmark /></Link>
        <nav aria-label="Nesta página" className="mr-auto ml-4 hidden gap-6 font-semibold text-ink-2 md:flex">
          <a href="#recursos" className="hover:text-ink">Recursos</a>
          <a href="#codigo" className="hover:text-ink">Código aberto</a>
          <a href="#perguntas" className="hover:text-ink">Perguntas</a>
        </nav>
        <div className="ml-auto flex items-center gap-1 md:ml-0"><Access nav /></div>
      </header>

      <main id="conteudo">
        <section className={cx(WRAP, "pt-8 pb-16 sm:pt-12 sm:pb-24")}>
          <div className="mb-8 grid items-end gap-x-12 gap-y-6 sm:mb-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <h1 className="text-[clamp(2.15rem,1.2rem+4.2vw,4.4rem)] leading-[0.98] tracking-[-0.02em]">Controle financeiro que mostra quanto sobra do mês</h1>
            <div>
              <p className="max-w-[44ch] text-lg">Renda, contas fixas, cartões, metas e investimentos num lugar só. Gratuito, de código aberto e sem pedir a senha do seu banco.</p>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1"><Access /><a href="#codigo" className="inline-flex min-h-11 items-center md:min-h-10"><span className="link">Rodar no meu computador</span></a></div>
            </div>
          </div>
          <NoteDemo />
        </section>

        <Section id="recursos" title="O mês inteiro numa tela" about="O que vence, o que já saiu e se você está gastando mais rápido do que costuma." className="bg-[color-mix(in_oklab,var(--c-garoupa)_22%,var(--page))]">
          <MonthScreen />
        </Section>

        <section className="bg-surface py-16 sm:py-24">
          <div className={cx(WRAP, "grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]")}>
            <div>
              <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">Um gasto por linha</h2>
              <p className="mt-4 max-w-[40ch] text-lg text-ink-2">Escreva como falaria. O valor, a data, a conta, as parcelas e a categoria saem da frase.</p>
              <p className="mt-4 max-w-[40ch] text-lg text-ink-2">Ou traga o extrato do banco: o que já estava anotado não entra duas vezes.</p>
            </div>
            <QuickDemo />
          </div>
        </section>

        <section className="py-16 sm:py-24">
          <div className={cx(WRAP, "grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]")}>
            <div className="lg:order-last">
              <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">Faturas e parcelas, mês a mês</h2>
              <p className="mt-4 max-w-[44ch] text-lg text-ink-2">Cada compra cai na fatura certa pelo dia de fechamento. As parcelas aparecem nos meses em que ainda vão pesar.</p>
              <p className="mt-4 max-w-[44ch] text-lg text-ink-2">Antes de uma compra grande, compare: à vista com desconto ou parcelado sem juros.</p>
            </div>
            <CardScreen />
          </div>
        </section>

        <Section title="Metas e investimentos" about="A nota de cada meta vai sendo impressa conforme você guarda. Nos investimentos, o rendimento já vem com o imposto descontado." className="bg-surface">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] [&>div]:bg-page"><GoalScreen /><GrowthScreen /></div>
        </Section>

        <section id="codigo" className="bg-[#0c2230] py-16 text-[#e6f0f3] sm:py-24">
          <div className={cx(WRAP, "grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 lg:grid-cols-2")}>
            <div>
              <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">Código aberto, no seu computador se quiser</h2>
              <p className="mt-4 max-w-[48ch] text-lg text-[#a9c1cb]">O banco de dados já vem dentro. Com o Node instalado, estes comandos bastam para ter o seu.</p>
              <dl className="mt-8 grid gap-5 sm:grid-cols-2">
                <div><dt className="font-semibold">Para mais gente</dt><dd className="mt-1 text-[#a9c1cb]">Aponte para um PostgreSQL e publique onde preferir.</dd></div>
                <div><dt className="font-semibold">Licença MIT</dt><dd className="mt-1 text-[#a9c1cb]">Pode usar, mudar e publicar a sua versão.</dd></div>
              </dl>
              {REPOSITORY && <p className="mt-8"><a href={REPOSITORY} className="font-semibold underline underline-offset-4">Ver o código no GitHub</a></p>}
            </div>
            <Commands lines={[...(REPOSITORY ? [`git clone ${REPOSITORY}`, `cd ${REPOSITORY.split("/").pop()}`] : []), "npm install", "npm run dev"]} />
          </div>
        </section>

        <section id="perguntas" className={cx(WRAP, "scroll-mt-6 py-16 sm:py-24")}>
          <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
            <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">Perguntas</h2>
            <div className="border-t border-line-strong">
              {QUESTIONS.map(([question, answer]) => (
                <details key={question} className="group border-b border-line-strong">
                  <summary className="flex min-h-16 list-none items-center justify-between gap-6 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">{question}<PlusIcon size={20} aria-hidden className="shrink-0 text-ink-2 transition-transform duration-200 group-open:rotate-45" /></summary>
                  <p className="max-w-[62ch] pb-6 text-ink-2">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="relative isolate overflow-hidden bg-[color-mix(in_oklab,var(--c-garoupa)_30%,var(--surface))]">
          <div aria-hidden className="absolute inset-0 -z-10 text-(--c-garoupa) mask-[linear-gradient(to_right,rgb(0_0_0/0.12),#000_70%)]">
            <svg viewBox={`0 0 ${NOTE_WIDTH} ${NOTE_HEIGHT}`} preserveAspectRatio="xMaxYMid slice" className="absolute inset-0 size-full"><use href="#g-note" /><foreignObject x="506" y="118" width="100" height="64"><Mark className="size-full" /></foreignObject></svg>
          </div>
          <div className={cx(WRAP, "py-24 sm:py-36")}>
            <h2 className="max-w-[16ch] text-[clamp(2rem,1.2rem+4vw,4.4rem)] leading-[1] tracking-[-0.02em] [font-stretch:118%]">O porquinho guarda moeda. A garoupa mora na nota de cem.</h2>
            <div className="mt-8 flex flex-wrap gap-3"><Access /></div>
          </div>
        </section>
      </main>

      <footer className={cx(WRAP, "flex flex-wrap items-center gap-x-8 gap-y-2 py-8 text-ink-2")}>
        <p className="mr-auto">Garoupa, código aberto sob a licença MIT</p>
        <Link href="/entrar" className="inline-flex min-h-11 items-center hover:text-ink">Entrar</Link>
        <a href="#codigo" className="inline-flex min-h-11 items-center hover:text-ink">Rodar o seu</a>
        {REPOSITORY && <a href={REPOSITORY} className="inline-flex min-h-11 items-center hover:text-ink">Código no GitHub</a>}
      </footer>
    </div>
  );
}
