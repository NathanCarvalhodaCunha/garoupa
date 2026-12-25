import type { CategoryView } from "@/server/services/categories";
import type { WalletView } from "@/server/services/wallets";

/** O que as janelas de lançamento precisam saber sobre a pessoa. */
export interface Book {
  today: string;
  wallets: WalletView[];
  categories: CategoryView[];
  /** "tipo:descrição" para categoria, do que ela já lançou. */
  learned: Array<[string, string]>;
}

const LAST_WALLET = "ultima-conta";

export function lastWallet(): string | null {
  try {
    return localStorage.getItem(LAST_WALLET);
  } catch {
    return null;
  }
}

export function rememberWallet(id: string): void {
  try {
    localStorage.setItem(LAST_WALLET, id);
  } catch {
    // Navegação privada pode bloquear; só perde a comodidade.
  }
}
