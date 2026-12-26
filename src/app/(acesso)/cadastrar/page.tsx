import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth/forms";
import { Skeleton } from "@/components/ui/basics";
import { env } from "@/server/env";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <>
      <h1 className="text-3xl">Criar conta</h1>
      <p className="mt-2 mb-6 text-ink-2">É grátis e não pede a senha do seu banco.</p>
      <Suspense fallback={<div className="space-y-5"><Skeleton className="h-18" /><Skeleton className="h-22" /><Skeleton className="h-22" /><Skeleton className="h-12" /></div>}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  if (await getSession()) redirect("/painel");
  if (env().CADASTROS === "fechados") {
    return <p className="text-ink-2">Este Garoupa não está aceitando novos cadastros. Peça para quem cuida dele abrir um. Se já tem conta, <Link href="/entrar" className="link">entre por aqui</Link>.</p>;
  }
  return <SignUpForm />;
}
