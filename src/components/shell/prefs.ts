"use client";

import { useSyncExternalStore } from "react";

const EVENT = "garoupa:aparencia";
const subscribe = (listener: () => void) => {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento, a escolha vale só até recarregar.
  }
  window.dispatchEvent(new Event(EVENT));
};

export type Theme = "light" | "dark" | "system";

export const useTheme = (): Theme => useSyncExternalStore(subscribe, () => (read("tema") as Theme | null) ?? "system", () => "system");

export function setTheme(theme: Theme) {
  const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme === "system" ? system : theme;
  write("tema", theme === "system" ? null : theme);
}

export const useHidden = (): boolean => useSyncExternalStore(subscribe, () => read("valores") === "ocultos", () => false);

export function setHidden(hidden: boolean) {
  if (hidden) document.documentElement.dataset.private = "";
  else delete document.documentElement.dataset.private;
  write("valores", hidden ? "ocultos" : null);
}
