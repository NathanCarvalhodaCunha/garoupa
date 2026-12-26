import Link from "next/link";
import { formatMoney, formatPercent, type Cents } from "@/domain/money";
import type { Note } from "@/domain/types";
import { tone } from "../ui/basics";

export interface ShareItem {
  key: string;
  name: string;
  value: Cents;
  note: Note;
  href?: string;
  icon?: React.ReactNode;
  detail?: React.ReactNode;
}

/** Barras deitadas, do maior para o menor, com o valor escrito ao lado. */
export function ShareBars({ items, total }: { items: ShareItem[]; total: Cents }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.key} className="relative flex items-center gap-3">
          {item.icon}
          <div className="min-w-0 flex-1">
            <div className="name-row">
              {item.href ? <Link href={item.href} className="name font-semibold after:absolute after:inset-x-0 after:-inset-y-1.5 hover:underline">{item.name}</Link> : <span className="name font-semibold">{item.name}</span>}
              <span className="whitespace-nowrap"><span className="fig col">{formatMoney(item.value)}</span> <span className="col inline-block w-11 text-right text-sm text-ink-2">{total > 0 ? formatPercent(item.value / total, 0) : ""}</span></span>
            </div>
            <div aria-hidden className="mt-1 h-2 rounded-r-[4px]" style={{ ...tone(item.note), width: `${Math.max(0.6, (item.value / max) * 100)}%`, background: "var(--tone)" }} />
            {item.detail && <div className="mt-1 text-sm text-ink-2">{item.detail}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}
