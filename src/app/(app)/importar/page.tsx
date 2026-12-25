import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportScreen } from "@/components/importing/import-screen";
import { PageHeader, PageSkeleton } from "@/components/ui/basics";
import { getBook } from "@/server/page";

export const metadata: Metadata = { title: "Importar extrato" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  return (
    <>
      <PageHeader title="Importar extrato" lead="Traga o histórico do banco de uma vez. O que você já anotou é reconhecido e fica de fora." />
      <ImportScreen book={await getBook()} />
    </>
  );
}
