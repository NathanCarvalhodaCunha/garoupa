/**
 * Gravura das notas: linhas de guilhochê calculadas, como as do papel-moeda.
 * Fica uma vez na página; cada nota só aponta para ela e escolhe a cor da tinta.
 */
export const NOTE_WIDTH = 720;
export const NOTE_HEIGHT = 300;

const n = (value: number) => Number(value.toFixed(1));

function curve(points: Array<[number, number]>, closed = false): string {
  // Catmull-Rom convertida em Bézier: poucas amostras já dão uma linha lisa.
  const at = (i: number) => (closed ? points[(i + points.length) % points.length] : points[Math.min(points.length - 1, Math.max(0, i))]);
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

const wave = (length: number, parts: Array<[number, number]>) =>
  curve(Array.from({ length: Math.ceil(length / 14) + 1 }, (_, i) => {
    const x = i * 14;
    return [x, parts.reduce((y, [size, period]) => y + size * Math.sin((2 * Math.PI * x) / period), 0)];
  }));

const petals = (radius: number, depth: number, count: number) =>
  curve(Array.from({ length: count * 8 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (count * 8);
    const r = radius * (1 - depth + depth * Math.cos(count * angle));
    return [r * Math.cos(angle), r * Math.sin(angle)];
  }), true);

const SWELL = wave(NOTE_WIDTH + 420, [[7.5, 210], [2.4, 70]]);
const CORAL = petals(112, 0.27, 7);
const SHELL = petals(74, 0.13, 9);
const HEM = wave(NOTE_WIDTH + 60, [[4.2, 21]]);

const spin = (id: string, turns: number, span: number) =>
  Array.from({ length: turns }, (_, i) => <use key={i} href={`#${id}`} transform={`rotate(${n((span * i) / turns)})`} />);

export function EngravingDefs() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute" focusable="false">
      <defs>
        <path id="g-swell" d={SWELL} />
        <path id="g-coral" d={CORAL} />
        <path id="g-shell" d={SHELL} />
        <path id="g-hem" d={HEM} />
        <g id="g-rose">
          {spin("g-coral", 18, 360 / 7)}
          {spin("g-shell", 10, 40)}
        </g>
        <g id="g-note" fill="none" stroke="currentColor" strokeWidth="0.8">
          <g opacity="0.6">
            {Array.from({ length: 50 }, (_, i) => <use key={i} href="#g-swell" transform={`translate(${n(-((i * 9) % 210))} ${n(-6 + i * 6.4)})`} />)}
            {Array.from({ length: 50 }, (_, i) => <use key={i} href="#g-swell" transform={`translate(${n(-210 + ((i * 9) % 210))} ${n(-3 + i * 6.4)}) scale(1 -1)`} />)}
          </g>
          <use href="#g-rose" transform="translate(556 150)" strokeWidth="0.9" />
          <g strokeWidth="1">
            {[15, NOTE_HEIGHT - 15].map((y) => (
              <g key={y}>
                {[0, 7, 14].map((x) => <use key={x} href="#g-hem" transform={`translate(${-x} ${y})`} />)}
              </g>
            ))}
          </g>
        </g>
      </defs>
    </svg>
  );
}
