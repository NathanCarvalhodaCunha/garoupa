"use client";

import { DataTable, inkVar, Legend, Plot, Tooltip, useCursor, type Ink } from "./parts";
import { niceScale } from "./scale";

export interface LineSeries {
  name: string;
  values: Array<number | null>;
  ink: Ink;
  area?: boolean;
  dashed?: boolean;
}

export function LineChart({ label, titles, series, xLabels, reference, height = 220, tableHead }: {
  label: string;
  /** Nome de cada ponto, usado no balão e na tabela. */
  titles: string[];
  series: LineSeries[];
  xLabels: Array<{ index: number; text: string; strong?: boolean; hideOnSmall?: boolean }>;
  reference?: { value: number; label: string };
  height?: number;
  tableHead: string;
}) {
  const count = titles.length;
  const { index, handlers } = useCursor(count, "point");
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const scale = niceScale(Math.max(...all, reference?.value ?? 0, 1), Math.min(...all, 0));
  const x = (i: number) => (count > 1 ? i / (count - 1) : 0.5);
  const y = (value: number) => (scale.max - value) / (scale.max - scale.min);

  return (
    <figure>
      {series.length > 1 && <Legend items={series.map((s) => ({ ...s, line: true }))} />}
      <Plot {...scale} height={height} label={label} handlers={handlers} xLabels={xLabels.map((l) => ({ ...l, at: x(l.index) }))}>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {series.map((s) => {
            const points = s.values.flatMap((value, i) => (value === null ? [] : [[x(i) * 100, y(value) * 100] as const]));
            if (points.length === 0) return null;
            const line = points.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)}`).join("");
            return (
              <g key={s.name}>
                {s.area && <path d={`${line}L${points.at(-1)![0].toFixed(2)} ${(y(0) * 100).toFixed(2)}L${points[0][0].toFixed(2)} ${(y(0) * 100).toFixed(2)}Z`} fill={inkVar(s.ink)} opacity="0.12" />}
                <path d={line} fill="none" stroke={inkVar(s.ink)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 5" : undefined} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>
        {reference && (
          <div aria-hidden className="absolute inset-x-0 border-t-[1.5px] border-dashed border-ink-2" style={{ top: `${y(reference.value) * 100}%` }}>
            <span className="absolute right-0 bottom-0.5 rounded-[3px] bg-surface px-1 text-xs font-semibold">{reference.label}</span>
          </div>
        )}
        {series.map((s) => {
          const last = s.values.reduce<number>((found, value, i) => (value !== null ? i : found), -1);
          const at = index !== null && s.values[index] !== null && s.values[index] !== undefined ? index : index === null ? last : -1;
          if (at < 0 || (s.dashed && index === null)) return null;
          return <span key={s.name} aria-hidden className="absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-surface" style={{ left: `${x(at) * 100}%`, top: `${y(s.values[at]!) * 100}%`, background: inkVar(s.ink) }} />;
        })}
        {index !== null && (
          <>
            <div aria-hidden className="absolute inset-y-0 -z-0 w-px bg-line-strong" style={{ left: `${x(index) * 100}%` }} />
            <Tooltip at={x(index)} title={titles[index]} rows={series.map((s) => ({ name: s.name, value: s.values[index] ?? null, ink: s.ink, line: true, dashed: s.dashed }))} />
          </>
        )}
      </Plot>
      <DataTable head={[tableHead, ...series.map((s) => s.name)]} rows={titles.map((title, i) => [title, ...series.map((s) => s.values[i] ?? null)])} />
    </figure>
  );
}
