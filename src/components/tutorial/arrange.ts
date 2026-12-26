export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Scene {
  /** O que está em destaque, medido a partir do topo da página, e não da janela. */
  target: Box;
  /** Não rola junto com a página, como a barra do celular e o menu do computador. */
  fixed: boolean;
  card: { width: number; height: number };
  view: { width: number; height: number };
  /** Onde a página está e até onde ela rola. */
  scroll: number;
  maxScroll: number;
  /** O que o cartão não cobre: o menu do computador, à esquerda, e a barra do celular, embaixo. */
  left: number;
  bottom: number;
}

export interface Arrangement {
  x: number;
  y: number;
  scroll: number;
}

/** Do alvo ao cartão, e do cartão à beira da janela. */
const GAP = 22;
const EDGE = 16;
const DOCK_EDGE = 10;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Sem lugar ao lado do alvo, o cartão fica parado no pé da tela, e "Próximo" não foge do dedo. */
export const isDocked = (view: Scene["view"]) => view.width < 1024 || isLow(view);
/** Celular deitado: quase não sobra altura, então o cartão vai para o canto. */
const isLow = (view: Scene["view"]) => view.height < 520;

/** Onde o cartão fica no pé da tela. Com o celular deitado, no canto que esconde menos do alvo. */
export function dock({ card, view, bottom, target }: Pick<Scene, "card" | "view" | "bottom"> & { target?: Box }) {
  const y = Math.max(DOCK_EDGE, view.height - bottom - DOCK_EDGE - card.height);
  if (!isLow(view)) return { x: (view.width - card.width) / 2, y };
  const right = view.width - card.width - DOCK_EDGE;
  const hides = (x: number) => (target ? Math.max(0, Math.min(x + card.width, target.left + target.width) - Math.max(x, target.left)) : 0);
  return { x: hides(DOCK_EDGE) < hides(right) ? DOCK_EDGE : right, y };
}

/** Até onde o recorte desce. No celular, um alvo mais alto que a tela termina atrás do cartão, e não por cima da barra. */
export function cutoff({ card, view, bottom }: Pick<Scene, "card" | "view" | "bottom">) {
  if (!isDocked(view)) return Infinity;
  return view.height - bottom - (isLow(view) ? 0 : DOCK_EDGE + card.height / 2);
}

/** Até onde a página rola e onde o cartão para, para o alvo e a explicação aparecerem juntos. */
export function arrange(scene: Scene): Arrangement {
  const { target, fixed, card, view, maxScroll, left, bottom } = scene;
  /** Mostra uma altura no meio do espaço livre. Se ela não cabe, mostra o começo. */
  const reveal = (height: number, room: number, margin: number) => {
    if (fixed) return scene.scroll;
    const start = height + 2 * margin <= room ? target.top - (room - height) / 2 : target.top - 1.5 * margin;
    return clamp(start, 0, maxScroll);
  };

  if (isDocked(view)) {
    const { x, y } = dock(scene);
    return { x, y, scroll: reveal(target.height, isLow(view) ? view.height - bottom : y, EDGE) };
  }

  const after = target.left + target.width + GAP;
  const before = target.left - GAP - card.width;
  const beside = after + card.width + EDGE <= view.width ? after : before >= left + EDGE ? before : null;
  if (beside !== null) {
    const scroll = reveal(target.height, view.height, EDGE);
    return { x: beside, y: clamp(target.top - scroll, EDGE, view.height - card.height - EDGE), scroll };
  }

  // Alvo largo demais para ter algo do lado: o cartão vai embaixo, em cima ou, sem lugar, no canto.
  const scroll = reveal(target.height + GAP + card.height, view.height, EDGE);
  const top = target.top - scroll;
  const below = top + target.height + GAP;
  const above = top - GAP - card.height;
  const x = clamp(target.left, left + EDGE, view.width - card.width - EDGE);
  if (below + card.height + EDGE <= view.height) return { x, y: below, scroll };
  if (above >= EDGE) return { x, y: above, scroll };
  return { x: view.width - card.width - EDGE, y: view.height - card.height - EDGE, scroll };
}
