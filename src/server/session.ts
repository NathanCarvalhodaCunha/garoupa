import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { todayIn } from "@/domain/dates";
import { getAuth } from "./auth";
import type { Ctx } from "./context";
import { getDb } from "./db/client";
import { env } from "./env";
import { registerDue } from "./services/ledger";
import { getPreferences } from "./services/preferences";

export const getSession = cache(async () => {
  // Os cabeçalhos vêm antes: ao gerar o site não há visita, e a espera termina aqui, sem abrir o banco.
  const request = await headers();
  return (await getAuth()).api.getSession({ headers: request });
});

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/entrar");
  return session.user;
}

/** Último dia em que os fixos de cada pessoa foram conferidos neste processo. */
const checked = new Map<string, string>();

/**
 * Contexto da pessoa logada. É a única porta para os dados: sem sessão válida,
 * manda para o login. Também registra os fixos em débito automático que venceram.
 */
export const getCtx = cache(async (): Promise<Ctx> => {
  const user = await requireUser();
  const ctx: Ctx = { db: await getDb(), userId: user.id, today: todayIn(env().APP_TIMEZONE) };
  if (checked.get(user.id) !== ctx.today) {
    await getPreferences(ctx);
    await registerDue(ctx);
    checked.set(user.id, ctx.today);
  }
  return ctx;
});

export const getPrefs = cache(async () => getPreferences(await getCtx()));
