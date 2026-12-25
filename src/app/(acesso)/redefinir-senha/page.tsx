import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ResetForm } from "@/components/auth/forms";
import { Skeleton } from "@/components/ui/basics";
import { one } from "@/server/page";

export const metadata: Metadata = { title: "Nova senha", referrer: "no-referrer", robots: { index: false } };

export default function Page({ searchParams }: PageProps<"/redefinir-senha">) {
  return (
    <>
      <h1 className="mb-6 text-3xl">Nova senha</h1>
      <Suspense fallback={<Skeleton className="h-32" />}><Content searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/redefinir-senha">, "searchParams">) {
  const token = one((await searchParams).token);
  if (!token) return <p className="text-ink-2">Este link está incompleto. <Link className="link" href="/esqueci-senha">Peça um novo</Link>.</p>;
  return <ResetForm token={token} />;
}
