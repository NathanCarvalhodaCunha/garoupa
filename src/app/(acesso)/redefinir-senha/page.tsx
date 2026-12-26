import type { Metadata } from "next";
import { Suspense } from "react";
import { DeadLink, ResetForm } from "@/components/auth/forms";
import { Skeleton } from "@/components/ui/basics";
import { getAuth } from "@/server/auth";
import { one } from "@/server/page";
import { resetTokenWorks } from "@/server/reset";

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
  if (!token) return <DeadLink>Este link está incompleto.</DeadLink>;
  if (!(await resetTokenWorks(await getAuth(), token))) return <DeadLink>Este link já foi usado ou venceu.</DeadLink>;
  return <ResetForm token={token} />;
}
