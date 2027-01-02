import type { Auth } from "./auth";

/**
 * O que as telas pedem (components/auth/call.ts), e nada mais. A biblioteca de login responde a dezenas
 * de outros caminhos, e alguns deles entregariam a chave da sessão ou uma senha para ser adivinhada.
 */
const OPEN = new Set(
  [
    "/sign-in/email", "/sign-up/email", "/sign-out", "/request-password-reset", "/reset-password", "/update-user", "/change-password",
    "/revoke-other-sessions", "/delete-user",
  ].map((path) => `/api/auth${path}`),
);

/** Sobra para nome, e-mail e senhas. Sem um teto, um pedido de 60 MB era lido inteiro só para ser recusado. */
const MAX_BYTES = 16 * 1024;

const refuse = (status: number, code: string) => Response.json({ code }, { status, headers: { "cache-control": "no-store" } });

/** O corpo do pedido. Nulo quando passa do tamanho, sem ler o resto. */
async function readBody(request: Request): Promise<Buffer<ArrayBuffer> | null> {
  const reader = request.body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      await reader!.cancel();
      return null;
    }
    parts.push(part.value);
  }
  return Buffer.concat(parts);
}

/** A porta do login. O que não está na lista é recusado antes de chegar à biblioteca e ao banco. */
export async function answerAuth(auth: () => Promise<Auth>, request: Request): Promise<Response> {
  if (!OPEN.has(new URL(request.url).pathname)) return refuse(404, "NOT_FOUND");
  const body = await readBody(request);
  if (!body) return refuse(413, "TOO_LARGE");
  return (await auth()).handler(new Request(request.url, { method: "POST", headers: request.headers, body }));
}
