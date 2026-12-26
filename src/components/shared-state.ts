"use client";

import { useSyncExternalStore } from "react";

/** Um valor que qualquer parte da tela lê e troca, sem passar propriedades por toda a árvore. */
export function sharedState<T>(initial: T, now: T = initial) {
  let value = now;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    // Enquanto o HTML do servidor é assumido pelo React, vale o valor inicial, que é o que ele desenhou.
    use: () => useSyncExternalStore(subscribe, () => value, () => initial),
  };
}
