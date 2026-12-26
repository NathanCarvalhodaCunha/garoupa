import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authCall } from "@/components/auth/call";
import { ForgotForm, ResetForm, SignInForm, SignUpForm } from "@/components/auth/forms";

// O HTML que chega antes do JavaScript: num celular lento, é com ele que a pessoa lida por alguns segundos.
const PAGES = [
  ["entrar", renderToString(createElement(SignInForm, { next: "/painel", canSignUp: true }))],
  ["criar conta", renderToString(createElement(SignUpForm))],
  ["esqueci a senha", renderToString(createElement(ForgotForm))],
  ["nova senha", renderToString(createElement(ResetForm, { token: "abc" }))],
] as const;

describe("formulários de acesso, antes de a página responder", () => {
  it.each(PAGES)("%s: o botão espera, para um toque adiantado não recarregar a página", (_, html) => {
    expect(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).toMatch(/ disabled=""/);
  });

  it.each(PAGES)("%s: o que já foi digitado não é apagado quando o React assume", (_, html) => {
    expect(html).toMatch(/<input/);
    expect(html).not.toMatch(/<input[^>]* value=/);
  });
});

describe("quando passa do limite de tentativas", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([["540", "9 minutos"], ["12", "1 minuto"], [null, "1 minuto"]])("com %s segundos de espera, pede %s", async (seconds, wait) => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 429, headers: seconds ? { "x-retry-after": seconds } : {} }));
    expect(await authCall("/request-password-reset", {})).toMatchObject({ ok: false, error: `Muitas tentativas seguidas. Espere ${wait} e tente de novo.` });
  });
});
