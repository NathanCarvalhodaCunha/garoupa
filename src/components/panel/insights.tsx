import Link from "next/link";
import type { Insight, InsightTone } from "@/domain/insights";
import { CheckCircleIcon, InfoIcon, LightningIcon, WarningIcon, type Icon } from "../icons";
import { cx, WithAmounts } from "../ui/basics";

const LOOK: Record<InsightTone, { icon: Icon; color: string }> = {
  alert: { icon: WarningIcon, color: "text-danger" },
  watch: { icon: LightningIcon, color: "text-warn" },
  good: { icon: CheckCircleIcon, color: "text-good" },
  info: { icon: InfoIcon, color: "text-accent" },
};

export const Insights = ({ insights }: { insights: Insight[] }) => (
  <ul className="divide-y divide-line">
    {insights.map((insight) => {
      const { icon: Glyph, color } = LOOK[insight.tone];
      return (
        <li key={insight.id}>
          <Link href={insight.href} className="flex gap-3 rounded-control py-3">
            <Glyph size={21} weight="fill" className={cx("mt-0.5 shrink-0", color)} aria-hidden />
            <span className="min-w-0"><span className="block font-semibold"><WithAmounts text={insight.title} /></span><span className="block text-sm text-ink-2"><WithAmounts text={insight.detail} /></span></span>
          </Link>
        </li>
      );
    })}
  </ul>
);
