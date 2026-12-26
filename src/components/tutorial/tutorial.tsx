"use client";

import dynamic from "next/dynamic";
import type { Book } from "../entry/book";
import { useTutorial, type View } from "./store";

export interface TutorialProps {
  /** A conta ainda não viu o tutorial. */
  first: boolean;
  /** A conta está com os dados de exemplo. */
  sample: boolean;
  /** Ainda não há nada anotado, e o tutorial vai pôr o exemplo. Só interessa no primeiro acesso. */
  untouched: boolean;
  name: string;
  book: Book;
}

/** A janela mexe na página inteira, então espera o React assumir tudo que veio pronto do servidor. */
const pageReady = () => new Promise<void>((done) => {
  const whenIdle = () => (window.requestIdleCallback ?? window.setTimeout)(() => done());
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
});

// Ele abre uma vez na vida da conta, então o código só é baixado nessa hora. Se a rede falhar, o sistema segue sem ele.
const Tour = dynamic(() => Promise.all([import("./tour"), pageReady()]).then(([tour]) => tour, () => ({ default: () => null })), { ssr: false });

/** No primeiro acesso o tutorial abre sozinho; depois, só quando a pessoa pede. */
export function Tutorial(props: TutorialProps) {
  const chosen = useTutorial();
  // Quem começou já tem o exemplo. Numa conta vazia, o passo guardado nesta aba é de quem a usou antes.
  const left = props.untouched && chosen?.at !== "closed";
  const view: View = chosen && !left ? chosen : { at: props.first ? "welcome" : "closed" };
  return view.at === "closed" ? null : <Tour view={view} {...props} />;
}
