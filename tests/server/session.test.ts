import { beforeEach, expect, it, vi } from "vitest";

const io = vi.fn<() => Promise<void>>();
const getAuth = vi.fn(async () => ({ api: { getSession: async () => ({ user: { id: "ana" } }) } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth", () => ({ getAuth }));

const { getSession } = await import("@/server/session");
beforeEach(() => getAuth.mockClear());

it("um rascunho de tela para antes de abrir o banco", async () => {
  // É assim que o Next segura um rascunho: a espera nunca termina.
  io.mockReturnValue(new Promise(() => {}));
  void getSession();
  await new Promise((done) => setTimeout(done, 20));
  expect(getAuth).not.toHaveBeenCalled();
});

it("uma visita de verdade segue e encontra a sessão", async () => {
  io.mockResolvedValue();
  expect((await getSession())?.user.id).toBe("ana");
});
