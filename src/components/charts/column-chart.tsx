"use client";

import { cx } from "../ui/basics";
import { DataTable, inkVar, Legend, Plot, Tooltip, useCursor, type Ink } from "./parts";
import { niceScale } from "./scale";

export interface ColumnSeries {
  name: string;
  values: number[];
  ink: Ink;
}

/** Colunas por mês, lado a lado ou empilhadas. */
export function ColumnChart({ label, titles, ticks, series, stacked, height = 230, tableHead, highlight, fadeFrom, totalName }: {
  label: string;
  titles: string[];
  ticks: string[];
  series: ColumnSeries[];
  stacked?: boolean;
  height?: number;
  tableHead: string;
  highlight?: number;
  /** A partir daqui os valores são previstos e ficam mais claros. */
  fadeFrom?: number;
  totalName?: string;
}) {
  const count = titles.length;
  const { index, handlers } = useCursor(count, "band");
  const totals = titles.map((_, i) => series.reduce((sum, s) => sum + s.values[i], 0));
  const scale = niceScale(stacked ? Math.max(...totals, 1) : Math.max(...series.flatMap((s) => s.values), 1));

  return (
    <figure>
      {series.length > 1 && <Legend items={series} />}
      <Plot {...scale} height={height} label={label} handlers={handlers} xLabels={ticks.map((text, i) => ({ at: (i + 0.5) / count, text, strong: i === highlight, hideOnSmall: count > 8 && (count - 1 - i) % 2 === 1 }))}>
        <div aria-hidden className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
          {titles.map((title, i) => (
            <div key={title} className={cx("relative flex h-full items-end justify-center gap-0.5 px-[12%]", index === i && "bg-[color-mix(in_oklab,var(--ink)_6%,transparent)]")}>
              {stacked ? (
                <div className="flex h-full w-full max-w-6 flex-col-reverse gap-0.5">
                  {series.map((s, n) => s.values[i] > 0 && (
                    <div key={s.name} className={cx("w-full", series.slice(n + 1).every((other) => other.values[i] <= 0) && "rounded-t-[4px]")} style={{ height: `${(s.values[i] / scale.max) * 100}%`, background: inkVar(s.ink), opacity: fadeFrom !== undefined && i >= fadeFrom ? 0.55 : 1 }} />
                  ))}
                </div>
              ) : (
                series.map((s) => (
                  <div key={s.name} className="w-full max-w-5 rounded-t-[4px]" style={{ height: `${(Math.max(0, s.values[i]) / scale.max) * 100}%`, background: inkVar(s.ink), opacity: fadeFrom !== undefined && i >= fadeFrom ? 0.55 : 1 }} />
                ))
              )}
            </div>
          ))}
        </div>
        {index !== null && (
          <Tooltip
            at={(index + 0.5) / count} title={titles[index]}
            rows={[...series.map((s) => ({ name: s.name, value: s.values[index], ink: s.ink })), ...(totalName ? [{ name: totalName, value: stacked ? totals[index] : series[0].values[index] - (series[1]?.values[index] ?? 0) }] : [])]}
          />
        )}
      </Plot>
      <DataTable
        head={[tableHead, ...series.map((s) => s.name), ...(totalName ? [totalName] : [])]}
        rows={titles.map((title, i) => [title, ...series.map((s) => s.values[i]), ...(totalName ? [stacked ? totals[i] : series[0].values[i] - (series[1]?.values[i] ?? 0)] : [])])}
      />
    </figure>
  );
}
