/** Escala do eixo com números redondos: 0, 500, 1.000… */
export function niceScale(max: number, min = 0, steps = 4): { ticks: number[]; min: number; max: number } {
  const span = Math.max(max, 0) - Math.min(min, 0) || 100;
  const raw = span / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw - 1e-9)!;
  const low = Math.floor(Math.min(min, 0) / step) * step;
  const high = Math.ceil((Math.max(max, 0) || step) / step) * step;
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(Math.round(value));
  return { ticks, min: low, max: high };
}
