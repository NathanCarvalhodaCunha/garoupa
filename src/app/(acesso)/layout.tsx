import type { Viewport } from "next";
import Link from "next/link";
import { Engraving } from "@/components/brand/engraving";
import { Wordmark } from "@/components/brand/logo";
import { Rosette, WHOLE } from "@/components/brand/rosette";
import { cx } from "@/components/ui/basics";
import { HUNDRED, SLOGAN } from "@/site";

export const viewport: Viewport = { themeColor: HUNDRED };

const HOME = "block w-fit rounded-control";

/** O azul com o círculo fica ao lado do formulário no computador e em cima dele no tablet em pé e no celular. */
export default function AccessLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:grid-rows-1">
      <Engraving fine />
      <div className="hundred px-5 pt-5 pb-6 sm:px-10 sm:pb-8 lg:sticky lg:top-0 lg:order-last lg:h-dvh lg:p-0 lg:[container-type:size]">
        <Link href="/" className={cx(HOME, "lg:hidden")}><Wordmark /></Link>
        <div className="mt-4 flex items-center justify-between gap-4 sm:justify-center sm:gap-12 sm:max-lg:portrait:flex-col sm:max-lg:portrait:gap-6 sm:max-lg:portrait:text-center lg:mt-0 lg:h-full lg:flex-col lg:gap-[6cqh] lg:text-center">
          <Rosette fine parts={WHOLE} className="w-[clamp(4.75rem,27vw,6.5rem)] shrink-0 sm:w-[min(20dvh,17rem)] max-lg:landscape:order-last max-sm:order-last lg:w-[min(60cqh,74cqw)]" />
          <p className="max-w-[21ch] text-[clamp(1rem,4.9vw,1.1875rem)] leading-[1.35] font-bold text-balance [font-stretch:112%] sm:max-w-[24ch] sm:text-2xl sm:leading-[1.12] sm:portrait:text-3xl sm:portrait:leading-[1.06] lg:text-3xl lg:leading-[1.06]">{SLOGAN}</p>
        </div>
      </div>
      <div className="flex flex-col px-5 py-8 sm:px-10 lg:py-6 short:py-5">
        <Link href="/" className={cx(HOME, "max-lg:hidden")}><Wordmark /></Link>
        <main className="mx-auto w-full max-w-sm sm:my-auto lg:py-10 short:py-5">{children}</main>
      </div>
    </div>
  );
}
