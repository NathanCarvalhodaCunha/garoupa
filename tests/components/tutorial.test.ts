import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV } from "@/components/shell/routes";
import { arrange, cutoff, type Scene } from "@/components/tutorial/arrange";
import { firstOf, PARTS, STEPS } from "@/components/tutorial/steps";

const SOURCE = path.resolve(import.meta.dirname, "../../src");
const code = readdirSync(SOURCE, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => readFileSync(path.join(SOURCE, file), "utf8"))
  .join("\n");

describe("passos do tutorial", () => {
  it("passam por todas as telas do menu", () => {
    const seen = new Set(PARTS.map((part) => part.href));
    expect(NAV.map((item) => item.href).filter((href) => !seen.has(href))).toEqual([]);
  });

  it.each(STEPS.map((step) => [step.mark, step.title]))("“%s” ainda existe em alguma tela (%s)", (mark) => {
    // Sem a marca, o passo escurece a tela e não aponta para nada.
    expect(code).toMatch(new RegExp(`(data-tutorial|mark)=(\\{[^}]*)?"${mark}"`));
  });

  it("nenhuma marca se repete, e cada parte sabe onde começa", () => {
    expect(new Set(STEPS.map((step) => step.mark)).size).toBe(STEPS.length);
    PARTS.forEach((part, index) => expect(STEPS[firstOf(index)].title).toBe(part.steps[0].title));
  });
});

const COMPUTER = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const scene = (changes: Partial<Scene>): Scene => ({
  target: { left: 300, top: 200, width: 500, height: 300 }, fixed: false, card: { width: 360, height: 260 },
  view: COMPUTER, scroll: 0, maxScroll: 3000, left: 248, bottom: 0, ...changes,
});
const onPhone = (changes: Partial<Scene>) => scene({ view: PHONE, card: { width: 370, height: 250 }, left: 0, bottom: 65, ...changes });

/** Quanto do alvo o cartão esconde, em pixels quadrados. */
function hidden(s: Scene) {
  const { x, y, scroll } = arrange(s);
  const top = s.fixed ? s.target.top - s.scroll : s.target.top - scroll;
  const across = Math.min(x + s.card.width, s.target.left + s.target.width) - Math.max(x, s.target.left);
  const down = Math.min(y + s.card.height, top + s.target.height) - Math.max(y, top);
  return Math.max(0, across) * Math.max(0, down);
}

describe("lugar do cartão", () => {
  it("no computador, fica à direita do alvo ou, sem espaço, à esquerda dele", () => {
    expect(arrange(scene({})).x).toBe(300 + 500 + 22);
    expect(arrange(scene({ target: { left: 1000, top: 200, width: 400, height: 300 } })).x).toBe(1000 - 22 - 360);
  });

  it("ao lado de um alvo largo não cabe: vai para baixo, com os dois na tela", () => {
    const wide = scene({ target: { left: 280, top: 1500, width: 1128, height: 535 } });
    const { y, scroll } = arrange(wide);
    expect(y).toBe(1500 - scroll + 535 + 22);
    expect(y + 260).toBeLessThanOrEqual(900);
    expect(hidden(wide)).toBe(0);
  });

  it("não cobre o menu do computador", () => {
    const { x } = arrange(scene({ target: { left: 420, top: 100, width: 980, height: 200 } }));
    expect(x).toBeGreaterThan(248);
  });

  it("no pé da página não há mais o que rolar, e o cartão sobe para cima do alvo", () => {
    const last = scene({ target: { left: 280, top: 1700, width: 1128, height: 200 }, maxScroll: 1000 });
    expect(arrange(last).scroll).toBe(1000);
    expect(arrange(last).y).toBe(700 - 22 - 260);
  });

  it("no celular, para sempre no mesmo lugar, acima da barra", () => {
    const places = [100, 900, 2500].map((top) => arrange(onPhone({ target: { left: 16, top, width: 358, height: 200 } })));
    expect(new Set(places.map(({ x, y }) => `${x},${y}`))).toEqual(new Set(["10,519"]));
  });

  it("no celular, o que é mais alto que o espaço livre aparece desde o começo", () => {
    const { scroll } = arrange(onPhone({ target: { left: 16, top: 1000, width: 358, height: 900 } }));
    expect(1000 - scroll).toBe(24);
  });

  it("com o celular deitado, vai para o canto e troca de lado para não esconder o alvo", () => {
    const lying = (left: number, width: number) =>
      arrange(scene({ view: { width: 844, height: 390 }, card: { width: 320, height: 250 }, bottom: 65, left: 0, target: { left, top: 76, width, height: 44 } }));
    expect(lying(24, 796)).toMatchObject({ x: 844 - 320 - 10, y: 390 - 65 - 10 - 250 });
    expect(lying(694, 126).x).toBe(10);
  });

  it("o que não rola com a página não faz a página rolar", () => {
    expect(arrange(scene({ fixed: true, scroll: 640, target: { left: 16, top: 700, width: 216, height: 40 } })).scroll).toBe(640);
  });

  it("nunca sai da janela, e só cobre o alvo se não houver outro jeito", () => {
    for (const view of [COMPUTER, { width: 1024, height: 768 }, { width: 1280, height: 600 }, { width: 820, height: 1180 }, PHONE, { width: 320, height: 568 }]) {
      const small = view.width < 1024;
      const card = small ? { width: Math.min(448, view.width - 20), height: 260 } : { width: 360, height: 260 };
      const [left, bottom] = small ? [0, 65] : [248, 0];
      for (const top of [80, 700, 2600]) {
        for (const height of [44, 180, 420, 1200]) {
          for (const [from, to] of [[left + 24, view.width - 24], [left + 24, left + 200], [view.width - 180, view.width - 24]]) {
            const s = scene({ view, card, left, bottom, target: { left: from, top, width: to - from, height } });
            const { x, y, scroll } = arrange(s);
            expect(x).toBeGreaterThanOrEqual(0);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(x + card.width).toBeLessThanOrEqual(view.width);
            expect(y + card.height).toBeLessThanOrEqual(view.height);
            expect(scroll).toBeGreaterThanOrEqual(0);
            if (height + card.height + 100 < view.height - bottom) expect(hidden(s)).toBe(0);
          }
        }
      }
    }
  });
});

describe("fim do recorte", () => {
  it("no celular, um alvo comprido termina atrás do cartão, e não por cima da barra", () => {
    const { card, view, bottom } = onPhone({});
    const end = cutoff({ card, view, bottom });
    expect(end).toBeGreaterThan(519);
    expect(end).toBeLessThan(844 - 65 - 10);
  });

  it("no computador, segue até sair da janela", () => {
    expect(cutoff(scene({}))).toBe(Infinity);
  });
});
