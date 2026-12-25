import Link from "next/link";
import { EngravingDefs } from "@/components/brand/engraving";
import { Mark, Wordmark } from "@/components/brand/logo";

export default function AccessLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <EngravingDefs />
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="w-fit rounded-control"><Wordmark /></Link>
        <main className="my-auto w-full max-w-sm self-center py-10">{children}</main>
      </div>
      <div className="hidden flex-col bg-[color-mix(in_oklab,var(--c-garoupa)_26%,var(--surface))] lg:flex">
        <div aria-hidden className="relative flex-1 overflow-hidden text-(--c-garoupa)">
          <svg viewBox="0 0 330 300" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full"><g transform="translate(-391 0)"><use href="#g-note" /></g></svg>
          <Mark className="absolute top-1/2 left-1/2 w-[26%] -translate-1/2" />
        </div>
        <p className="px-10 py-8 text-2xl font-bold [font-stretch:112%]">O porquinho guarda moeda.<br />A garoupa mora na nota de cem.</p>
      </div>
    </div>
  );
}
