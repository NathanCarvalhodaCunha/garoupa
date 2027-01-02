import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowLogin, createAuth, type Auth } from "@/server/auth";
import * as schema from "@/server/db/schema";
import { isPrivateHost, safePath } from "@/server/hosts";
import { createResetToken, resetTokenWorks } from "@/server/reset";
import { listDevices } from "@/server/services/devices";
import { testDb } from "./helpers";

const HOST = "192.168.0.10:3000";
const PASSWORD = "tartaruga na praia";
let auth: Auth;
let ip = 0;

beforeEach(async () => {
  auth = createAuth(await testDb());
  ip++;
});

/** Navegador de mentira: guarda os cookies e manda o cabeçalho de origem. */
function browser(origin = `http://${HOST}`) {
  const jar = new Map<string, string>();
  return {
    jar,
    async call(path: string, body?: unknown, method = body === undefined ? "GET" : "POST", address = `10.0.${ip}.1`) {
      const response = await auth.handler(
        new Request(`http://${HOST}/api/auth${path}`, {
          method,
          headers: {
            host: HOST, origin, "x-forwarded-for": address, "content-type": "application/json",
            cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      for (const cookie of response.headers.getSetCookie()) {
        const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!;
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      const text = await response.text();
      return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
    },
  };
}

let people = 0;
async function signUp(b = browser()) {
  const email = `cadastro${++people}@exemplo.com`;
  const response = await b.call("/sign-up/email", { name: "  Lia   Souza ", email, password: PASSWORD });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return { b, email, id: response.body.user.id as string, cookie: response.headers.getSetCookie()[0] };
}

describe("cadastro e login", () => {
  it("cria a conta já logada, com a senha embaralhada no banco", async () => {
    const { b, email, id, cookie } = await signUp();
    expect((await b.call("/get-session")).body.user).toMatchObject({ email, name: "Lia Souza" });
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    // Na rede de casa não há https; marcar o cookie como Secure impediria o login no celular.
    expect(cookie).not.toMatch(/Secure/i);
    const [account] = await (await testDb()).select().from(schema.account).where(eq(schema.account.userId, id));
    expect(account.password).not.toContain(PASSWORD);
    expect(account.password!.length).toBeGreaterThan(80);
  });

  it("entra, sai e a sessão antiga deixa de valer", async () => {
    const { email } = await signUp();
    const b = browser();
    expect((await b.call("/sign-in/email", { email: email.toUpperCase(), password: PASSWORD })).status).toBe(200);
    const stolen = new Map(b.jar);
    await b.call("/sign-out", {});
    expect((await b.call("/get-session")).body).toBeNull();
    for (const [k, v] of stolen) b.jar.set(k, v);
    expect((await b.call("/get-session")).body).toBeNull();
  });

  it("não revela se o e-mail existe quando a senha está errada", async () => {
    const { email } = await signUp();
    const known = await browser().call("/sign-in/email", { email, password: "senha errada mesmo" });
    const unknown = await browser().call("/sign-in/email", { email: "ninguem@exemplo.com", password: "senha errada mesmo" });
    expect(known.status).toBe(401);
    expect([unknown.status, unknown.body]).toEqual([known.status, known.body]);
  });

  it("recusa senha fraca, nome vazio e e-mail repetido", async () => {
    const { email } = await signUp();
    const b = browser();
    expect((await b.call("/sign-up/email", { name: "Lia", email: "novo@exemplo.com", password: "1234567890" })).body.code).toBe("WEAK_PASSWORD");
    expect((await b.call("/sign-up/email", { name: "Lia", email: "novo@exemplo.com", password: "curta" })).body.code).toBe("WEAK_PASSWORD");
    expect((await b.call("/sign-up/email", { name: "   ", email: "novo@exemplo.com", password: PASSWORD })).body.code).toBe("INVALID_NAME");
    expect((await b.call("/sign-up/email", { name: "Lia", email, password: PASSWORD })).body.code).toMatch(/USER_ALREADY_EXISTS/);
    expect((await b.call("/sign-up/email", { name: "Lia", email: `${"a".repeat(243)}@exemplo.com`, password: PASSWORD })).body.code).toBe("INVALID_EMAIL");
  });

  it("o nome não esconde nem inverte nada, e continua aceitando emoji", async () => {
    const { b } = await signUp();
    const renamed = async (name: string) => [(await b.call("/update-user", { name })).body.code, (await b.call("/get-session")).body.user.name];
    expect(await renamed("Lia\u202e\u0000 So\u200buza")).toEqual([undefined, "Lia Souza"]);
    expect(await renamed("👩\u200d👧 Lia")).toEqual([undefined, "👩\u200d👧 Lia"]);
    for (const blank of ["\u200b\u200b\u200b", "\u200d\u200d\u200d", "a\u2060\u2060"]) expect((await renamed(blank))[0]).toBe("INVALID_NAME");
  });

  it("recusa pedidos vindos de outro site", async () => {
    const { b, email } = await signUp();
    const evil = browser("https://golpe.exemplo.com");
    for (const [k, v] of b.jar) evil.jar.set(k, v);
    expect((await evil.call("/sign-in/email", { email, password: PASSWORD })).status).toBe(403);
    expect((await evil.call("/delete-user", { password: PASSWORD })).status).toBe(403);
    expect((await b.call("/get-session")).body.user.email).toBe(email);
  });
});

describe("proteção contra adivinhar a senha", () => {
  it("limita por endereço de rede", async () => {
    const { email } = await signUp();
    const b = browser();
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await b.call("/sign-in/email", { email, password: "chute qualquer" })).status);
    expect(codes.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });

  it("limita por e-mail, mesmo trocando de endereço, e libera depois de 15 minutos", async () => {
    const db = await testDb();
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12, minutes));
    const tries = await Promise.all(Array.from({ length: 30 }, () => allowLogin(db, "Alvo@exemplo.com", at(0))));
    expect(tries.filter(Boolean)).toHaveLength(20);
    expect(await allowLogin(db, "alvo@exemplo.com", at(14))).toBe(false);
    expect(await allowLogin(db, "outra@exemplo.com", at(14))).toBe(true);
    expect(await allowLogin(db, "alvo@exemplo.com", at(16))).toBe(true);
  });

  it("num aparelho aberto, as telas que pedem a senha de novo também têm limite, e ele não prende os outros aparelhos", async () => {
    const { b: stolen, email } = await signUp();
    const mine = browser();
    await mine.call("/sign-in/email", { email, password: PASSWORD });
    const next = { newPassword: "baleia na serra" };
    const guesses = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        i % 2
          ? stolen.call("/delete-user", { password: `chute ${i}` }, "POST", `10.9.${i}.1`)
          : stolen.call("/change-password", { ...next, currentPassword: `chute ${i}` }, "POST", `10.9.${i}.1`),
      ),
    );
    expect(guesses.filter((g) => g.body.code === "INVALID_PASSWORD")).toHaveLength(20);
    expect(guesses.filter((g) => g.status === 429 && g.body.code === "TOO_MANY_ATTEMPTS")).toHaveLength(10);
    expect((await stolen.call("/change-password", { ...next, currentPassword: PASSWORD }, "POST", "10.9.99.1")).status).toBe(429);
    expect((await mine.call("/change-password", { ...next, currentPassword: PASSWORD })).status).toBe(200);
  });
});

describe("a pessoa cuida da própria conta", () => {
  it("trocar a senha derruba os outros aparelhos", async () => {
    const { b, email } = await signUp();
    const phone = browser();
    await phone.call("/sign-in/email", { email, password: PASSWORD });
    const next = "baleia na serra";
    expect((await b.call("/change-password", { currentPassword: "não é essa aqui", newPassword: next, revokeOtherSessions: true })).status).toBe(400);
    expect((await b.call("/change-password", { currentPassword: PASSWORD, newPassword: next, revokeOtherSessions: true })).status).toBe(200);
    expect((await phone.call("/get-session")).body).toBeNull();
    expect((await b.call("/get-session")).body.user.email).toBe(email);
    expect((await browser().call("/sign-in/email", { email, password: PASSWORD })).status).toBe(401);
    expect((await browser().call("/sign-in/email", { email, password: next })).status).toBe(200);
  });

  it("o link de nova senha funciona uma vez, sai dos aparelhos e não fica legível no banco", async () => {
    const { b, email } = await signUp();
    expect(await createResetToken(auth, "ninguem@exemplo.com")).toBeNull();
    const token = (await createResetToken(auth, email))!;
    const saved = await (await testDb()).select().from(schema.verification);
    expect(saved.length).toBeGreaterThan(0);
    expect(JSON.stringify(saved)).not.toContain(token);
    expect(await resetTokenWorks(auth, token)).toBe(true);

    const next = "lagosta de bicicleta";
    expect((await browser().call("/reset-password", { token, newPassword: "12345678901" })).status).toBe(400);
    expect((await browser().call("/reset-password", { token, newPassword: next })).status).toBe(200);
    expect((await b.call("/get-session")).body).toBeNull();
    expect((await browser().call("/reset-password", { token, newPassword: "outra frase qualquer" })).status).toBe(400);
    expect(await resetTokenWorks(auth, token)).toBe(false);
    expect((await browser().call("/sign-in/email", { email, password: next })).status).toBe(200);
  });

  it("trocada a senha, nenhum link pedido antes continua valendo", async () => {
    const { b, email } = await signUp();
    const other = (await createResetToken(auth, (await signUp()).email))!;
    const links = async () => [(await createResetToken(auth, email))!, (await createResetToken(auth, email))!];
    const working = (tokens: string[]) => Promise.all(tokens.map((token) => resetTokenWorks(auth, token)));

    const before = await links();
    expect((await b.call("/change-password", { currentPassword: "não é essa aqui", newPassword: "baleia na serra" })).status).toBe(400);
    expect(await working(before)).toEqual([true, true]);
    expect((await b.call("/change-password", { currentPassword: PASSWORD, newPassword: "baleia na serra", revokeOtherSessions: true })).status).toBe(200);
    expect(await working(before)).toEqual([false, false]);

    const after = await links();
    expect((await b.call("/reset-password", { token: after[0], newPassword: "lagosta de bicicleta" })).status).toBe(200);
    expect(await working(after)).toEqual([false, false]);
    expect(await resetTokenWorks(auth, other)).toBe(true);
  });

  it("um link de nova senha inventado ou vencido não abre o formulário", async () => {
    const { email } = await signUp();
    expect(await resetTokenWorks(auth, "inventado")).toBe(false);
    const token = (await createResetToken(auth, email))!;
    vi.setSystemTime(Date.now() + 61 * 60_000);
    try {
      expect(await resetTokenWorks(auth, token)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("não aceita foto nem nome gigante pelo caminho de editar perfil", async () => {
    const { b } = await signUp();
    expect((await b.call("/update-user", { name: "x".repeat(200) })).status).toBe(400);
    await b.call("/update-user", { name: "Lia", image: "data:image/png;base64,AAAA" });
    expect((await b.call("/get-session")).body.user).toMatchObject({ name: "Lia", image: null });
  });

  it("a lista de aparelhos aparece mesmo dias depois do login, só com os da pessoa e sem o token", async () => {
    const { email, id } = await signUp();
    await browser().call("/sign-in/email", { email, password: PASSWORD });
    const other = await signUp();
    const db = await testDb();
    const day = 24 * 60 * 60_000;
    vi.setSystemTime(Date.now() + 4 * day);
    try {
      const devices = await listDevices({ db, userId: id });
      expect(devices).toHaveLength(2);
      expect(Object.keys(devices[0]).sort()).toEqual(["id", "seen", "userAgent"]);
      expect(await listDevices({ db, userId: other.id })).toHaveLength(1);
      // Login vencido já não vale, então não é um aparelho conectado.
      vi.setSystemTime(Date.now() + 27 * day);
      expect(await listDevices({ db, userId: id })).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("excluir a conta pede a senha e apaga tudo", async () => {
    const { b, id } = await signUp();
    for (const [i, body] of [{}, { password: "" }, { password: null }, { callbackURL: "/" }, { token: "inventado" }, { password: "não é essa aqui" }].entries()) {
      const refused = await b.call("/delete-user", body, "POST", `10.8.${i}.1`);
      expect([refused.status, refused.body.code], JSON.stringify(body)).toEqual([400, "INVALID_PASSWORD"]);
    }
    expect((await b.call("/delete-user", { password: PASSWORD })).status).toBe(200);
    const db = await testDb();
    expect(await db.select().from(schema.user).where(eq(schema.user.id, id))).toEqual([]);
    expect(await db.select().from(schema.session).where(eq(schema.session.userId, id))).toEqual([]);
  });
});

describe("endereços", () => {
  it("reconhece a rede de casa e nada além dela", () => {
    for (const host of ["localhost:3000", "127.0.0.1", "[::1]:3000", "192.168.0.10:3000", "10.1.2.3", "172.20.0.2", "meupc:3000", "casa.local"]) {
      expect(isPrivateHost(host), host).toBe(true);
    }
    for (const host of ["exemplo.com", "172.32.0.1", "8.8.8.8", "localhost.exemplo.com", "192.168.0.10.exemplo.com"]) {
      expect(isPrivateHost(host), host).toBe(false);
    }
  });

  it("o login só devolve a pessoa para dentro do site", () => {
    expect(safePath("/fixos?mes=2026-12")).toBe("/fixos?mes=2026-12");
    for (const path of ["//golpe.com", "https://golpe.com", "/\\golpe.com", "/\tgolpe", "javascript:alert(1)", "", null]) {
      expect(safePath(path)).toBe("/painel");
    }
  });
});
