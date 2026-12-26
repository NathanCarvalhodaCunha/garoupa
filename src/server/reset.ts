import { randomBytes } from "node:crypto";
import type { Auth } from "./auth";

/** Pedido de nova senha feito por quem cuida do servidor. Nulo se o e-mail não tem conta. */
export async function createResetToken(auth: Auth, email: string): Promise<string | null> {
  const { internalAdapter } = await auth.$context;
  const found = await internalAdapter.findUserByEmail(email);
  if (!found) return null;
  const token = randomBytes(24).toString("base64url");
  await internalAdapter.createVerificationValue({ identifier: `reset-password:${token}`, value: found.user.id, expiresAt: new Date(Date.now() + 3_600_000) });
  return token;
}

/** Diz se um link de nova senha ainda serve, para a tela avisar antes de a pessoa escolher a senha. */
export async function resetTokenWorks(auth: Auth, token: string): Promise<boolean> {
  const found = await (await auth.$context).internalAdapter.findVerificationValue(`reset-password:${token}`);
  return !!found && found.expiresAt > new Date();
}
