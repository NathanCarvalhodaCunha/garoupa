import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth, type Auth } from "@/server/auth";
import { testDb } from "./helpers";

const SITE = "https://financas.exemplo.com";
const { later, sendMail } = vi.hoisted(() => {
  process.env.APP_URL = "https://financas.exemplo.com";
  process.env.SMTP_URL = "smtps://garoupa%40exemplo.com:senha-de-app@smtp.exemplo.com:465";
  process.env.EMAIL_FROM = "Garoupa <garoupa@exemplo.com>";
  return { later: [] as Array<() => Promise<unknown>>, sendMail: vi.fn() };
});
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => void later.push(task) }));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail }) }));

let auth: Auth;
let visit = 0;
let email = "";

async function call(path: string, body: unknown) {
  const response = await auth.handler(
    new Request(`${SITE}/api/auth${path}`, {
      method: "POST",
      headers: { origin: SITE, "x-forwarded-for": `10.1.${visit}.1`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  auth = createAuth(await testDb());
  later.length = 0;
  sendMail.mockReset();
  email = `esqueci${++visit}@exemplo.com`;
  expect((await call("/sign-up/email", { name: "Lia Souza", email, password: "tartaruga na praia" })).status).toBe(200);
});

describe("link de nova senha por e-mail", () => {
  it("responde sem esperar o envio, para a demora não mostrar quem tem conta", async () => {
    const known = await call("/request-password-reset", { email });
    expect(later).toHaveLength(1);
    expect(sendMail).not.toHaveBeenCalled();

    expect(await call("/request-password-reset", { email: "ninguem@exemplo.com" })).toEqual(known);
    expect(later).toHaveLength(1);
  });

  it("manda para a pessoa um link do site que troca a senha", async () => {
    await call("/request-password-reset", { email });
    await later[0]();
    const [message] = sendMail.mock.calls[0];
    expect(message).toMatchObject({ from: "Garoupa <garoupa@exemplo.com>", to: email });

    const token = message.text.match(/https:\/\/financas\.exemplo\.com\/redefinir-senha\?token=(\S+)/)?.[1];
    expect((await call("/reset-password", { newPassword: "caranguejo no mangue", token })).status).toBe(200);
    expect((await call("/sign-in/email", { email, password: "caranguejo no mangue" })).status).toBe(200);
  });

  it("guarda no registro o motivo quando o envio falha", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValue(new Error("535 senha recusada"));
    await call("/request-password-reset", { email });
    await later[0]();
    expect(log).toHaveBeenCalledExactlyOnceWith("O e-mail não foi enviado:", expect.objectContaining({ message: "535 senha recusada" }));
    log.mockRestore();
  });
});
