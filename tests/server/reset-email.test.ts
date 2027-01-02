import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth, type Auth } from "@/server/auth";
import { loginAttempt } from "@/server/db/schema";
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

async function call(path: string, body: unknown, address = `10.1.${visit}.1`) {
  const response = await auth.handler(
    new Request(`${SITE}/api/auth${path}`, {
      method: "POST",
      headers: { origin: SITE, "x-forwarded-for": address, "content-type": "application/json" },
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

  it("não repete o nome: qualquer um cria conta com o e-mail de outra pessoa e escreveria a carta por nós", async () => {
    const victim = "vitima@exemplo.com";
    await call("/sign-up/email", { name: "sua conta foi bloqueada, acesse golpe.exemplo", email: victim, password: "tartaruga na praia" });
    await call("/request-password-reset", { email: victim });
    await later[0]();
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: victim, text: expect.not.stringContaining("golpe") });
  });

  it("para na quinta carta da hora para a mesma pessoa e na centésima do dia, sem contar isso a quem pediu", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ask = async (i: number) => {
      const answer = await call("/request-password-reset", { email }, `10.2.${visit}.${i}`);
      await later.at(-1)!();
      return answer;
    };
    const answers: unknown[] = [];
    for (let i = 1; i <= 7; i++) answers.push(await ask(i));
    expect(answers.every((answer) => JSON.stringify(answer) === JSON.stringify(answers[0]))).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(5);
    expect(log.mock.calls).toEqual(Array(2).fill(["O e-mail não foi enviado:", expect.stringContaining("última hora")]));

    await (await testDb()).update(loginAttempt).set({ count: 100 });
    email = "outra-pessoa@exemplo.com";
    await call("/sign-up/email", { name: "Rui", email, password: "tartaruga na praia" });
    expect(await ask(8)).toEqual(answers[0]);
    expect(sendMail).toHaveBeenCalledTimes(5);
    expect(log).toHaveBeenLastCalledWith("O e-mail não foi enviado:", expect.stringContaining("24 horas"));
    await (await testDb()).delete(loginAttempt);
    log.mockRestore();
  });

  it("guarda no registro o motivo quando o envio falha, sem o endereço da pessoa", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await call("/request-password-reset", { email });
    sendMail.mockRejectedValueOnce(new Error("535 senha recusada"));
    await later[0]();
    sendMail.mockRejectedValueOnce(new Error(`550 5.1.1 <${email}>: caixa inexistente`));
    await later[0]();
    expect(log.mock.calls).toEqual([["O e-mail não foi enviado:", "535 senha recusada"], ["O e-mail não foi enviado:", "550 5.1.1 <(e-mail)>: caixa inexistente"]]);
    log.mockRestore();
  });
});
