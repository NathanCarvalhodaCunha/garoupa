import Link from "next/link";
import { cx } from "../ui/basics";

export const PERIODS = [6, 12, 24] as const;

export const PeriodNav = ({ months, category }: { months: number; category?: string }) => (
  <nav aria-label="Período" className="flex rounded-control bg-well p-1">
    {PERIODS.map((n) => (
      <Link
        key={n} scroll={false} href={`/analises?meses=${n}${category ? `&categoria=${encodeURIComponent(category)}` : ""}`} aria-current={n === months ? "true" : undefined}
        className={cx("grid min-h-9 place-items-center rounded-[6px] px-3 text-sm font-semibold md:pointer-fine:min-h-8", n === months ? "bg-field text-ink shadow-[0_1px_2px_var(--line)]" : "text-ink-2 hover:text-ink")}
      >
        {n} meses
      </Link>
    ))}
  </nav>
);
