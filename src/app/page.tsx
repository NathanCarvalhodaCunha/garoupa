import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Engraving } from "@/components/brand/engraving";
import { Wordmark } from "@/components/brand/logo";
import { Rosette, WHOLE } from "@/components/brand/rosette";
import { BankIcon, ChartBarIcon, ChartPieSliceIcon, DeviceMobileIcon, EyeSlashIcon, GithubLogoIcon, GlobeIcon, LinkedinLogoIcon, PlusIcon, RepeatIcon, type Icon } from "@/components/icons";
import { Commands } from "@/components/landing/commands";
import { MonthDemo } from "@/components/landing/month-demo";
import { QuickDemo } from "@/components/landing/quick-demo";
import { CardScreen, GoalScreen, GrowthScreen, MonthScreen } from "@/components/landing/screens";
import { cx } from "@/components/ui/basics";
import { ButtonLink } from "@/components/ui/controls";
import { env } from "@/server/env";
import { getSession } from "@/server/session";
import { CREATOR, HUNDRED, REPOSITORY, SLOGAN } from "@/site";

export const metadata: Metadata = { title: { absolute: "Garoupa: controle financeiro pessoal de código aberto" }, alternates: { canonical: "/" }, authors: [{ name: CREATOR.name, url: CREATOR.portfolio }], creator: CREATOR.name };
export const viewport: Viewport = { themeColor: HUNDRED };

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
    {nav && <ButtonLink look="plain" href="/entrar" className="max-sm:-mr-2 max-sm:px-2">Entrar</ButtonLink>}
    {open ? <ButtonLink href="/cadastrar" className={nav ? "max-sm:hidden" : undefined}>Criar conta</ButtonLink> : !nav && <ButtonLink href="/entrar">Entrar</ButtonLink>}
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

const MORE: Array<{ icon: Icon; name: string; text: string }> = [
  { icon: RepeatIcon, name: "Contas e receitas fixas", text: "O que entra e sai todo mês já aparece lançado, com um calendário do que vence." },
  { icon: ChartPieSliceIcon, name: "Orçamento", text: "Um limite para cada categoria, com aviso quando estiver chegando nele." },
  { icon: ChartBarIcon, name: "Análises", text: "Quanto entrou e saiu, o que mais pesa e o que já está comprometido nos próximos meses." },
  { icon: BankIcon, name: "Taxas do Banco Central", text: "O CDI e a inflação vêm da fonte, então o rendimento dos investimentos se atualiza sozinho." },
  { icon: EyeSlashIcon, name: "Valores escondidos", text: "Um toque borra todos os números, para abrir o painel em público." },
  { icon: DeviceMobileIcon, name: "Celular e computador", text: "Abre no navegador, vira um ícone na tela inicial e tem tema claro e escuro." },
];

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
      <Engraving fine />
      <a href="#conteudo" className="sr-only rounded-control bg-ink px-4 py-3 font-semibold text-page focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10">Pular para o conteúdo</a>
      <header className="hundred">
        <div className={cx(WRAP, "flex items-center gap-x-2 py-4 sm:gap-x-7")}>
          <Link href="/" aria-label="Garoupa, página inicial" className="flex rounded-control"><Wordmark /></Link>
          {/* No celular e no tablet, das abas só cabe a de quem criou. As outras partes estão logo abaixo, na mesma página. */}
          <nav aria-label="Nesta página" className="ml-auto flex gap-6 font-semibold whitespace-nowrap text-ink-2 lg:mr-auto lg:ml-4 [&_a]:tap">
            <a href="#recursos" className="hover:text-ink max-lg:hidden">Recursos</a>
            <a href="#codigo" className="hover:text-ink max-lg:hidden">Código aberto</a>
            <a href="#perguntas" className="hover:text-ink max-lg:hidden">Perguntas</a>
            <a href="#quem-criou" className="hover:text-ink max-[21rem]:hidden">Quem criou</a>
          </nav>
          <div className="flex items-center gap-1"><Access nav /></div>
        </div>
      </header>

      <main id="conteudo">
        <section className="hundred">
          <div className={cx(WRAP, "grid gap-x-14 gap-y-10 pt-6 pb-14 sm:pt-10 sm:pb-20 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] short:pt-4 short:pb-10")}>
            <div className="lg:self-end">
              <h1 className="text-[clamp(2.15rem,1rem+3.6vw,4rem)] leading-[1] tracking-[-0.02em] short:lg:text-5xl">Controle financeiro que mostra quanto sobra do mês</h1>
              <p className="mt-5 max-w-[50ch] text-lg text-ink-2">Renda, contas fixas, cartões, metas e investimentos num lugar só. Gratuito, de código aberto e sem pedir a senha do seu banco.</p>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-1"><Access /><a href="#codigo" className="inline-flex min-h-11 items-center md:pointer-fine:min-h-10"><span className="link">Rodar no meu computador</span></a></div>
            </div>
            <MonthDemo />
          </div>
        </section>

        <Section id="recursos" title="O mês inteiro numa tela" about="O que vence, o que já saiu e se você está gastando mais rápido do que costuma.">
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

        <Section title="Metas e investimentos" about="O círculo de cada meta ganha cor conforme você guarda. Nos investimentos, o rendimento já vem com o imposto descontado." className="bg-surface">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] [&>div]:bg-page"><GoalScreen /><GrowthScreen /></div>
        </Section>

        <section className="py-16 sm:py-24">
          <div className={cx(WRAP, "grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]")}>
            <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">O que mais vem junto</h2>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {MORE.map(({ icon: Glyph, name, text }) => (
                <div key={name} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4">
                  <Glyph size={26} className="mt-0.5 text-accent" aria-hidden />
                  <div><dt className="text-lg font-bold">{name}</dt><dd className="mt-1 max-w-[42ch] text-ink-2">{text}</dd></div>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="codigo" className="bg-[#0c2230] py-16 text-[#e6f0f3] sm:py-24 dark:bg-[#071720]">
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

        <section id="quem-criou" className="grid bg-surface py-16 sm:py-24 lg:min-h-[min(100dvh,56rem)] lg:content-center">
          <div className={cx(WRAP, "grid items-center gap-x-12 gap-y-8 sm:grid-cols-[auto_minmax(0,1fr)] lg:gap-x-20")}>
            <Rosette fine note="garoupa" parts={WHOLE} label={`Foto de ${CREATOR.name}`} className="w-60 sm:w-64 lg:w-[27rem]">
              <span className="fig absolute inset-[17%] grid place-items-center overflow-hidden rounded-full bg-page text-5xl text-(--tone) lg:text-7xl">
                {CREATOR.initials}
                <Image src={CREATOR.photo} alt="" fill sizes="(min-width: 64rem) 18rem, 11rem" className="object-cover" />
              </span>
            </Rosette>
            <div>
              <h2 className="text-[clamp(1.75rem,1.2rem+2.4vw,3.1rem)] leading-[1.04]">Quem criou o Garoupa</h2>
              <p className="mt-5 text-2xl font-bold">{CREATOR.name}</p>
              <p className="mt-1 text-lg text-ink-2">Desenvolvimento de sistemas, em Atibaia, SP</p>
              <p className="mt-5 max-w-[52ch] text-lg text-ink-2">Fez o Garoupa para organizar as contas de casa, com um usuário para cada pessoa da família. Depois abriu o código, para qualquer um usar, estudar e melhorar.</p>
              <div className="mt-7 flex flex-wrap gap-3 max-sm:*:grow">
                <ButtonLink rel="author" href={CREATOR.portfolio}><GlobeIcon size={20} aria-hidden />Portfólio</ButtonLink>
                <ButtonLink rel="author" look="quiet" href={CREATOR.linkedin}><LinkedinLogoIcon size={20} aria-hidden />LinkedIn</ButtonLink>
                <ButtonLink rel="author" look="quiet" href={CREATOR.github}><GithubLogoIcon size={20} aria-hidden />GitHub</ButtonLink>
              </div>
            </div>
          </div>
        </section>

        <section className="hundred">
          <div className={cx(WRAP, "grid items-center gap-x-16 gap-y-9 py-16 max-lg:justify-items-center max-lg:text-center sm:py-24 lg:grid-cols-[minmax(0,1fr)_auto]")}>
            <div>
              <h2 className="max-w-[19ch] text-[clamp(2rem,1.2rem+3.4vw,4rem)] leading-[1.02] tracking-[-0.02em]">{SLOGAN}</h2>
              <div className="mt-8 flex flex-wrap gap-3 max-lg:justify-center"><Access /></div>
            </div>
            <Rosette fine parts={WHOLE} className="w-56 max-lg:order-first sm:w-72 lg:w-96" />
          </div>
        </section>
      </main>

      <footer className={cx(WRAP, "flex flex-wrap items-center gap-x-8 gap-y-2 py-8 text-ink-2")}>
        <p className="mr-auto">Garoupa, código aberto sob a licença MIT</p>
        <Link href="/entrar" className="inline-flex min-h-11 items-center hover:text-ink">Entrar</Link>
        <a href="#codigo" className="inline-flex min-h-11 items-center hover:text-ink">Rodar o seu</a>
        <a href="#quem-criou" className="inline-flex min-h-11 items-center hover:text-ink">Quem criou</a>
        {REPOSITORY && <a href={REPOSITORY} className="inline-flex min-h-11 items-center hover:text-ink">Código no GitHub</a>}
      </footer>
    </div>
  );
}
