import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { DataTools, DeleteAccount, LeaveOthers, LookForm, PasswordForm, ProfileForm } from "@/components/settings/account";
import { TutorialButton } from "@/components/tutorial/button";
import { PageHeader, PageSkeleton } from "@/components/ui/basics";
import { relativeDay, todayIn } from "@/domain/dates";
import { deviceName } from "@/domain/device";
import { formatMoney } from "@/domain/money";
import { getAuth } from "@/server/auth";
import { env } from "@/server/env";
import { isUntouched } from "@/server/services/preferences";
import { getCtx, getPrefs, getSession, requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Ajustes" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

const Section = ({ title, about, children, mark }: { title: string; about?: ReactNode; children: ReactNode; mark?: string }) => (
  <section data-tutorial={mark} className="grid gap-x-12 gap-y-4 border-t border-line-strong py-7 md:grid-cols-[15rem_minmax(0,34rem)]">
    <div><h2 className="text-lg">{title}</h2>{about && <p className="mt-1 text-sm text-ink-2">{about}</p>}</div>
    <div className="min-w-0">{children}</div>
  </section>
);

async function Content() {
  const ctx = await getCtx();
  const [user, session, prefs, sessions, untouched] = await Promise.all([
    requireUser(), getSession(), getPrefs(), (await getAuth()).api.listSessions({ headers: await headers() }), isUntouched(ctx),
  ]);
  const { APP_TIMEZONE } = env();
  // O identificador de cada sessão nunca vai para o navegador.
  const devices = sessions
    .map((s) => ({ id: s.id, name: deviceName(s.userAgent), current: s.id === session?.session.id, seen: s.updatedAt }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.seen.getTime() - a.seen.getTime());

  return (
    <>
      <PageHeader title="Ajustes" />
      <Section title="Você"><ProfileForm key={user.name} name={user.name} email={user.email} /></Section>
      <Section mark="aparencia" title="Aparência"><LookForm note={prefs.note} /></Section>
      <Section title="Teto do mês" about="Quanto vale o círculo do mês, no Painel.">
        <p>{prefs.monthlyLimit ? <>Seu teto é <strong className="fig">{formatMoney(prefs.monthlyLimit)}</strong>.</> : "O círculo vale tudo que entra."} <Link className="link" href="/orcamento">Mudar no orçamento</Link></p>
      </Section>
      <Section title="Tutorial" about="Como usar cada tela."><TutorialButton /></Section>
      <Section title="Senha" about="Trocar a senha desconecta os outros aparelhos."><PasswordForm /></Section>
      <Section title="Aparelhos conectados">
        <ul className="mb-4 divide-y divide-line">
          {devices.map((d) => (
            <li key={d.id} className="flex justify-between gap-4 py-2"><span className="font-semibold">{d.name}</span><span className="text-ink-2">{d.current ? "este aparelho" : `usado ${relativeDay(todayIn(APP_TIMEZONE, d.seen), ctx.today)}`}</span></li>
          ))}
        </ul>
        {devices.length > 1 && <LeaveOthers />}
      </Section>
      <Section mark="dados" title="Seus dados" about="São seus: leve embora quando quiser."><DataTools empty={untouched} /></Section>
      <Section title="Excluir conta" about="Apaga o login e tudo que está guardado."><DeleteAccount email={user.email} /></Section>
    </>
  );
}
