"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { openWindow } from "../entry/store";
import { DotsThreeIcon, PlusIcon } from "../icons";
import { cx } from "../ui/basics";
import { buttonClass } from "../ui/controls";
import { Dialog } from "../ui/overlays";
import { NAV } from "./routes";

const isHere = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function SideNav() {
  return <SideLinks pathname={usePathname()} />;
}

export function SideLinks({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Principal" className="flex flex-1 flex-col gap-4 overflow-y-auto py-5 [scrollbar-width:thin] short:gap-2 short:py-3">
      {[0, 1, 2, 3].map((group) => (
        <ul key={group} className={cx("space-y-0.5", group === 3 && "mt-auto")}>
          {NAV.filter((item) => item.group === group).map((item) => {
            const here = isHere(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href} aria-current={here ? "page" : undefined} data-here={here || undefined}
                  className={cx("flex min-h-9 items-center gap-3 rounded-control px-3 text-[0.95rem] transition-colors duration-150 short:min-h-7.5", here ? "bg-surface font-semibold text-ink" : "text-ink-2 hover:bg-[color-mix(in_oklab,var(--surface)_50%,transparent)] hover:text-ink")}
                >
                  <item.icon size={20} weight={here ? "fill" : "regular"} className={cx("shrink-0", here && "text-accent")} aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}

export const NewButton = ({ className }: { className?: string }) => (
  <button type="button" data-tutorial="botao" className={buttonClass("primary", "md", className)} onClick={() => openWindow({ type: "new" })} title="Atalho: N">
    <PlusIcon size={18} weight="bold" aria-hidden />
    Nova transação
  </button>
);

export function TabBar() {
  return <Tabs pathname={usePathname()} />;
}

const TABS = ["/painel", "/transacoes", "/fixos"].map((href) => NAV.find((item) => item.href === href)!);

/** Barra do celular: o que se usa todo dia ao alcance do polegar, o resto em "Mais". */
export function Tabs({ pathname }: { pathname: string }) {
  const [more, setMore] = useState(false);
  const tab = "flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-xs text-ink-2";
  const link = (item: (typeof NAV)[number]) => {
    const here = isHere(pathname, item.href);
    return (
      <Link key={item.href} href={item.href} aria-current={here ? "page" : undefined} data-here={here || undefined} className={cx(tab, here && "font-semibold text-ink")}>
        <item.icon size={23} weight={here ? "fill" : "regular"} className={cx(here && "text-accent")} aria-hidden />
        {item.label}
      </Link>
    );
  };
  const rest = NAV.filter((item) => !TABS.includes(item));
  const inMore = rest.some((item) => isHere(pathname, item.href));
  return (
    <>
      <nav aria-label="Principal" data-bar className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto flex h-16 max-w-lg items-center px-1">
          {TABS.slice(0, 2).map(link)}
          <div className="flex flex-1 justify-center">
            <button type="button" aria-label="Nova transação" data-tutorial="botao" onClick={() => openWindow({ type: "new" })} className="grid size-12 place-items-center rounded-full bg-button text-on-button transition-transform duration-150 active:scale-95">
              <PlusIcon size={24} weight="bold" aria-hidden />
            </button>
          </div>
          {TABS.slice(2).map(link)}
          <button type="button" aria-haspopup="dialog" data-here={inMore || undefined} className={cx(tab, inMore && "font-semibold text-ink")} onClick={() => setMore(true)}>
            <DotsThreeIcon size={23} weight="bold" aria-hidden />
            Mais
          </button>
        </div>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title="Mais">
        <ul className="grid grid-cols-2 gap-2">
          {rest.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={() => setMore(false)} aria-current={isHere(pathname, item.href) ? "page" : undefined} className={cx("flex min-h-14 items-center gap-3 rounded-control bg-well px-3 font-semibold", isHere(pathname, item.href) && "outline-2 outline-accent")}>
                <item.icon size={22} className="shrink-0 text-accent" aria-hidden />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
