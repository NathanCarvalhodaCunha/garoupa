import { arrange, cutoff, dock, isDocked, type Box } from "./arrange";

/** Folga entre o que está em destaque e a borda do recorte. */
const PAD = 8;

const boxOf = (element: Element): Box => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
};
/** Só o que aparece: as telas visitadas antes continuam na página, escondidas. */
const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0;
});
const marked = (mark: string) => visible(`[data-tutorial="${mark}"]`);
export const isOnScreen = (mark: string) => marked(mark).length > 0;

function around(boxes: Box[], pad: number): Box {
  const left = Math.min(...boxes.map((b) => b.left)) - pad;
  const top = Math.min(...boxes.map((b) => b.top)) - pad;
  return { left, top, width: Math.max(...boxes.map((b) => b.left + b.width)) + pad - left, height: Math.max(...boxes.map((b) => b.top + b.height)) + pad - top };
}

const cut = (box: Box, end: number): Box => ({ ...box, height: Math.max(0, Math.min(box.height, end - box.top)) });

const SIDES = ["left", "top", "width", "height"] as const;
const distance = (a: Box, b: Box) => Math.max(...SIDES.map((side) => Math.abs(a[side] - b[side])));

/** Um recorte que desliza até o alvo e, depois de chegar, anda colado nele enquanto a página rola. */
function glider(still: boolean) {
  let box: Box | null = null;
  let landed = false;
  return {
    release: () => { landed = false; },
    follow(to: Box | null, elapsed: number): Box | null {
      if (!to || still) return (box = to);
      // Alvo novo depois de uma tela carregar: o recorte nasce em volta dele e aperta.
      box ??= around([to], 30);
      const from = box;
      const gap = distance(from, to);
      if (gap > 80) landed = false;
      if (landed || gap < 0.7) {
        landed = true;
        return (box = to);
      }
      const ease = 1 - Math.exp(-elapsed / 75);
      return (box = Object.fromEntries(SIDES.map((side) => [side, from[side] + (to[side] - from[side]) * ease])) as unknown as Box);
    },
  };
}

const px = (value: number) => Math.round(value * 10) / 10;

/** Retângulo de cantos redondos, para vazar o véu. */
function outline({ left, top, width, height }: Box, corner: number): string {
  const r = Math.min(corner, width / 2, height / 2);
  const [x, y, w, h] = [px(left), px(top), px(width - 2 * r), px(height - 2 * r)];
  const turn = (dx: number, dy: number) => `a${px(r)} ${px(r)} 0 0 1 ${px(dx)} ${px(dy)}`;
  return `M${px(x + r)} ${y}h${w}${turn(r, r)}v${h}${turn(-r, r)}h${-w}${turn(-r, -r)}v${-h}${turn(r, -r)}Z`;
}

const isFixed = (element: HTMLElement | null): boolean =>
  element !== null && (["fixed", "sticky"].includes(getComputedStyle(element).position) || isFixed(element.parentElement));

export interface Aim {
  mark: string;
  /** A tela onde o alvo mora. */
  path: string;
  /** O passo mostra uma janela por cima da tela, e o menu fica atrás dela. */
  overMenu?: boolean;
  /** Avisa quando a tela já carregou e o alvo não está nela. */
  onAbsent?: () => void;
}

/**
 * O recorte iluminado e o lugar do cartão. Confere o alvo a cada quadro, e não só ao trocar de passo: a página
 * rola, os dados chegam, o celular gira, e o destaque continua em cima da coisa certa.
 */
export function spotlight({ card, veil, ring }: { card: HTMLElement; veil: SVGPathElement; ring: SVGRectElement }) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const main = glider(still);
  const menu = glider(still);
  let aim: Aim | null = null;
  let element: HTMLElement | null = null;
  let corner = 0;
  let fixed = false;
  let scene = "";
  let drawn = "";
  let last = performance.now();
  let frame = requestAnimationFrame(tick);

  function place(x: number, y: number, docked: boolean, height: number) {
    // Preso pelo pé, um texto mais longo cresce para cima, e os botões ficam onde estavam.
    card.style.top = docked ? "auto" : "0";
    card.style.bottom = docked ? `${px(height - y - card.offsetHeight)}px` : "auto";
    card.style.transform = `translate3d(${px(x)}px, ${docked ? 0 : px(y)}px, 0)`;
    card.dataset.docked = String(docked);
    // Só a partir do segundo lugar ele desliza: o primeiro é onde ele aparece.
    if (!card.dataset.placed) requestAnimationFrame(() => { card.dataset.placed = "true"; });
  }

  function tick(time: number) {
    frame = requestAnimationFrame(tick);
    const elapsed = Math.min(60, time - last);
    last = time;
    if (!aim) return;

    const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
    const here = aim.overMenu ? [] : visible("[data-here]").map(boxOf);
    const bar = visible("[data-bar]")[0];
    const bottom = bar ? view.height - bar.getBoundingClientRect().top : 0;
    const arrived = location.pathname === aim.path;
    const found = arrived ? marked(aim.mark) : [];
    const size = { width: card.offsetWidth, height: card.offsetHeight };

    if (found.length === 0) {
      // Ainda carregando: o cartão espera onde está. Na primeira vez, aparece no pé ou no meio da tela.
      const waiting = `${view.width}x${view.height}`;
      if (!card.dataset.placed || (isDocked(view) && scene !== waiting)) {
        const spot = isDocked(view) ? dock({ card: size, view, bottom }) : { x: (view.width - size.width) / 2, y: (view.height - size.height) / 2 };
        place(spot.x, spot.y, isDocked(view), view.height);
        scene = waiting;
      }
      if (arrived && aim.onAbsent && visible("main [data-tutorial]").length > 0) {
        const { onAbsent } = aim;
        aim = null;
        return onAbsent();
      }
    } else {
      if (element !== found[0]) {
        element = found[0];
        fixed = isFixed(element);
        corner = found.length > 1 ? 14 : parseFloat(getComputedStyle(element).borderTopLeftRadius) || 6;
      }
      const target = around(found.map(boxOf), 0);
      const inPage = { ...target, top: target.top + window.scrollY };
      const next = [aim.mark, view.width, view.height, size.width, size.height, bottom, ...SIDES.map((side) => Math.round((fixed ? target : inPage)[side] / 4))].join();
      if (next !== scene) {
        scene = next;
        const side = visible("aside")[0];
        const spot = arrange({
          target: inPage, fixed, card: size, view, bottom, left: side ? side.getBoundingClientRect().right : 0,
          scroll: window.scrollY, maxScroll: document.documentElement.scrollHeight - view.height,
        });
        if (Math.abs(spot.scroll - window.scrollY) > 2) window.scrollTo({ top: spot.scroll, behavior: still ? "instant" : "smooth" });
        place(spot.x, spot.y, isDocked(view), view.height);
        main.release();
      }
    }

    const end = fixed ? Infinity : cutoff({ card: size, view, bottom });
    const hole = main.follow(found.length > 0 ? cut(around(found.map(boxOf), PAD), end) : null, elapsed);
    const tab = menu.follow(here.length > 0 ? around(here, 0) : null, elapsed);
    const path = `M-60-60H${view.width + 60}V${view.height + 400}H-60Z${hole ? outline(hole, corner + PAD) : ""}${tab ? outline(tab, 8) : ""}`;
    if (path === drawn) return;
    drawn = path;
    veil.setAttribute("d", path);
    ring.style.display = hole ? "" : "none";
    if (hole) {
      const r = Math.min(corner + PAD, hole.width / 2, hole.height / 2);
      for (const [name, value] of Object.entries({ x: hole.left, y: hole.top, width: hole.width, height: hole.height, rx: r })) ring.setAttribute(name, String(px(value)));
    }
  }

  return {
    aim(next: Aim) {
      aim = next;
      element = null;
      scene = "";
      main.release();
    },
    stop: () => cancelAnimationFrame(frame),
  };
}
