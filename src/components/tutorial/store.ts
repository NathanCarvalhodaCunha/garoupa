"use client";

import { sharedState } from "../shared-state";

export type View =
  | { at: "closed" }
  | { at: "welcome" }
  /** A lista de partes. `from` é o passo de quem a abriu no meio do tutorial. */
  | { at: "parts"; from?: number }
  | { at: "step"; step: number; back?: boolean }
  /** A despedida. `from` é o passo de quem saiu antes do fim. */
  | { at: "end"; from?: number };

const KEY = "tutorial";

/** Quem recarrega a página ou usa o "voltar" do navegador no meio do tutorial continua de onde estava. */
function resume(): View | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as View | null;
  } catch {
    return null;
  }
}

// Nulo: ninguém abriu nem fechou nada. Quem decide é o servidor, que sabe se este é o primeiro acesso.
const view = sharedState<View | null>(null, resume());

export const useTutorial = view.use;
export const stepIsOpen = () => view.get()?.at === "step";

export function showTutorial(next: View) {
  view.set(next);
  try {
    if (next.at === "closed" || next.at === "welcome") sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento, recarregar a página volta para o começo.
  }
}

/** Abre a lista de partes. É por onde se volta ao tutorial depois do primeiro acesso. */
export const openTutorial = () => showTutorial({ at: "parts" });

/** O que o tutorial escreve no campo de lançar, no lugar da pessoa. */
export const typed = sharedState<string | null>(null);
