import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/forms";
import { Skeleton } from "@/components/ui/basics";
import { env } from "@/server/env";
import { safePath } from "@/server/hosts";
import { one } from "@/server/page";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Entrar" };

export default function Page({ searchParams }: PageProps<"/entrar">) {
  return (
    <>
      <h1 className="mb-6 text-3xl">Entrar</h1>
      <Suspense fallback={<div className="space-y-5"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-11" /></div>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const params = await searchParams;
  const next = safePath(one(params.depois));
  if (await getSession()) redirect(next);
  return (
    <>
      {one(params.senha) === "nova" && <p role="status" className="mb-4 rounded-control bg-surface px-3 py-2 font-semibold text-good">Senha trocada. Entre com a nova.</p>}
      <SignInForm next={next} canSignUp={env().CADASTROS === "abertos"} />
    </>
  );
}
