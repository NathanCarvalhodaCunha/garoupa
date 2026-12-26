/**
 * A gravura do dinheiro de papel: linhas de guilhochê calculadas, no formato do círculo da garoupa.
 * Entra uma vez na página, como um molde vazado. Cada círculo só escolhe as cores que aparecem por trás.
 */
const n = (value: number) => Number(value.toFixed(1));

/** Uma flor de pétalas iguais. Girada sobre si mesma várias vezes, ela vira a trama. */
function petals(radius: number, depth: number, count: number): string {
  const points = Array.from({ length: count * 8 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (count * 8);
    const r = radius * (1 - depth + depth * Math.cos(count * angle));
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
  // Catmull-Rom convertida em Bézier: poucas amostras já dão uma linha lisa.
  const at = (i: number) => points[(i + points.length) % points.length];
  const steps = points.map((p1, i) => {
    const [p0, p2, p3] = [at(i - 1), at(i + 1), at(i + 2)];
    return `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  });
  return `M${n(points[0][0])} ${n(points[0][1])}${steps.join("")}Z`;
}

const CORAL = petals(112, 0.27, 7);
const SHELL = petals(74, 0.13, 9);

function mold(coral: number, shell: number, stroke: number): string {
  const spin = (id: string, copies: number, span: number) =>
    Array.from({ length: copies }, (_, i) => `<use href='#${id}' transform='rotate(${n((span * i) / copies)})'/>`).join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='-113 -113 226 226'><defs><path id='c' d='${CORAL}'/><path id='s' d='${SHELL}'/></defs><g fill='none' stroke='#000' stroke-width='${stroke}'>${spin("c", coral, 360 / 7)}${spin("s", shell, 40)}</g></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/[<>#]/g, encodeURIComponent)}")`;
}

const BASE = `.rosette{--engraving:${mold(15, 8, 1.1)}}`;
// Num círculo grande a mesma linha ficaria grossa: na tela larga ele ganha mais linhas, e mais finas.
const FINE = `@media (min-width:64rem){.rosette.rosette-fine{--engraving:${mold(24, 13, 0.65)}}}`;

/** O molde dos círculos. `fine` acrescenta o dos círculos grandes. */
export const Engraving = ({ fine }: { fine?: boolean }) => (
  <style href={fine ? "gravura-fina" : "gravura"} precedence="low">{fine ? BASE + FINE : BASE}</style>
);
