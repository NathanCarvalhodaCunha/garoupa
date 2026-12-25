import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ForgotForm } from "@/components/auth/forms";
import { Skeleton } from "@/components/ui/basics";
import { emailConfigured, env } from "@/server/env";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function Page() {
  return (
    <>
      <h1 className="mb-3 text-3xl">Recuperar senha</h1>
      <Suspense fallback={<Skeleton className="h-32" />}><Content /></Suspense>
      <p className="mt-6 text-sm"><Link className="link" href="/entrar">Voltar para o login</Link></p>
    </>
  );
}

async function Content() {
  await connection();
  if (emailConfigured()) {
    return (
      <>
        <p className="mb-6 text-ink-2">Diga o e-mail da sua conta e enviamos um link para criar uma nova senha.</p>
        <ForgotForm />
      </>
    );
  }
  return (
    <div className="space-y-3 text-ink-2">
      <p>Este Garoupa não envia e-mails. Peça um link de nova senha para quem cuida da instalação.</p>
      <p>É você quem cuida? Abra o terminal na pasta do projeto e rode:</p>
      <code className="block overflow-x-auto rounded-control bg-surface px-3 py-2 text-ink">{env().COMANDO_SENHA}</code>
      <p>O comando mostra um link que vale por 1 hora.</p>
    </div>
  );
}
