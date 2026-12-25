import { normalize } from "./text";

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const COMMON = [
  "senha", "password", "qwerty", "qwertyuiop", "asdfghjkl", "abcdefghij", "1q2w3e4r5t", "iloveyou", "teamo", "brasil", "flamengo",
  "corinthians", "palmeiras", "saopaulo", "garoupa", "dinheiro", "jesus", "deusefiel", "familia", "mudar123", "admin", "administrador",
];

/** Diz o que há de errado com a senha, ou null se ela serve. */
export function passwordProblem(password: string, email = ""): string | null {
  if (password.length < PASSWORD_MIN) return `Use pelo menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `Use no máximo ${PASSWORD_MAX} caracteres.`;
  const plain = normalize(password).replace(/\s/g, "");
  if (new Set(plain).size < 4) return "Essa senha repete demais os mesmos caracteres.";
  if ("01234567890123456789".includes(plain) || "98765432109876543210".includes(plain)) return "Uma sequência de números é fácil de adivinhar.";
  // "senha12345", "Flamengo2026": palavra conhecida com enfeite no fim.
  const letters = plain.replace(/[^a-z]/g, "");
  if (COMMON.some((word) => plain === word || letters === word)) return "Essa senha é muito comum. Junte palavras que só você ligaria.";
  const user = normalize(email.split("@")[0] ?? "");
  if (user.length >= 4 && plain.includes(user)) return "Não use seu e-mail na senha.";
  return null;
}
