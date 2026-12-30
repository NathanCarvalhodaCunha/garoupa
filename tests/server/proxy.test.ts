import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "@/proxy";

/** Para onde vai quem pede este endereço. */
const visit = (path: string, method = "GET", cookie = "") =>
  proxy(new NextRequest(`http://localhost${path}`, { method, headers: { cookie } })).headers.get("location")?.replace("http://localhost", "") ?? "segue";

it("sem sessão, abrir uma tela leva ao login, que depois volta para ela", () => {
  expect(visit("/painel")).toBe("/entrar");
  expect(visit("/transacoes?mes=2027-01")).toBe("/entrar?depois=%2Ftransacoes%3Fmes%3D2027-01");
  expect(visit("/transacoes", "GET", "garoupa.session_token=abc")).toBe("segue");
});

it("salvar com a sessão vencida chega até a ação, que é quem confere e responde", () => {
  expect(visit("/transacoes", "POST")).toBe("segue");
});
