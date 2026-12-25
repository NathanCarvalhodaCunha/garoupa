import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/controls";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
      <Link href="/" className="w-fit rounded-control"><Wordmark /></Link>
      <main className="my-auto flex max-w-xl flex-col items-start gap-3 py-10">
        <h1 className="text-2xl">Essa página não existe</h1>
        <p className="text-ink-2">O endereço pode ter mudado ou ter sido digitado com algum erro.</p>
        <ButtonLink href="/painel" className="mt-2">Abrir meu painel</ButtonLink>
      </main>
    </div>
  );
}
