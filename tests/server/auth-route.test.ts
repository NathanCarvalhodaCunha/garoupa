import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Auth } from "@/server/auth";
import { answerAuth } from "@/server/auth-route";

const SITE = "https://financas.exemplo.com";
let arrived: Request[] = [];
/** No lugar da biblioteca de login, só anota o que chegou até ela. */
const library = async () => ({ handler: async (request: Request) => (arrived.push(request), new Response("ok")) }) as unknown as Auth;
const ask = (where: string, init: RequestInit = {}) => answerAuth(library, new Request(`${SITE}${where}`, { method: "POST", body: "{}", ...init }));

beforeEach(() => void (arrived = []));

describe("a porta do login", () => {
  it("atende tudo o que as telas pedem, com o pedido como veio", async () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"));
    const asked = new Set(files.flatMap((file) => [...readFileSync(path.join("src", file), "utf8").matchAll(/authCall\("([^"]+)"/g)].map((m) => m[1])));
    expect([...asked].sort()).toEqual([
      "/change-password", "/delete-user", "/request-password-reset", "/reset-password", "/revoke-other-sessions", "/sign-in/email", "/sign-out",
      "/sign-up/email", "/update-user",
    ]);
    for (const where of asked) expect((await ask(`/api/auth${where}`)).status, where).toBe(200);
    expect(arrived).toHaveLength(asked.size);

    await ask("/api/auth/sign-in/email", { body: '{"email":"lia@exemplo.com"}', headers: { cookie: "a=1", "x-forwarded-for": "10.0.0.1" } });
    const request = arrived.at(-1)!;
    expect([request.url, request.method, request.headers.get("cookie"), request.headers.get("x-forwarded-for"), await request.text()]).toEqual([
      `${SITE}/api/auth/sign-in/email`, "POST", "a=1", "10.0.0.1", '{"email":"lia@exemplo.com"}',
    ]);
  });

  it("recusa o resto da biblioteca: chave da sessão, conferir senha, trocar e-mail", async () => {
    for (const where of ["/get-session", "/list-sessions", "/verify-password", "/change-email", "/revoke-session", "/list-accounts", "/ok", "", "/sign-in/email/", "/sign-in/email/..", "/Sign-In/email", "//sign-in/email", "/sign-in%2Femail"]) {
      expect((await ask(`/api/auth${where}`)).status, where).toBe(404);
    }
    expect(arrived).toEqual([]);
  });

  it("não lê um corpo gigante", async () => {
    let sent = 0;
    const endless = new ReadableStream({ pull: (stream) => stream.enqueue(new Uint8Array((sent += 1024) && 1024)) });
    expect((await ask("/api/auth/sign-in/email", { body: endless, duplex: "half" } as RequestInit)).status).toBe(413);
    expect(sent).toBeLessThan(20 * 1024);
    expect((await ask("/api/auth/sign-in/email", { body: "x".repeat(16 * 1024) })).status).toBe(200);
    expect((await ask("/api/auth/sign-in/email", { body: "x".repeat(16 * 1024 + 1) })).status).toBe(413);
    expect(arrived).toHaveLength(1);
  });
});
