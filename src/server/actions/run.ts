import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { UserError, type Ctx } from "../context";
import { reasonOf } from "../db/errors";
import { getCtx } from "../session";

export type Result<T = void> = { ok: true; data: T } | { ok: false; error: string; field?: string };

/** Registra a falha em poucas linhas: o motivo e por onde ela passou. */
function report(error: unknown): void {
  const path = error instanceof Error ? error.stack?.split("\n").filter((line) => line.trimStart().startsWith("at ")).slice(0, 8) : [];
  console.error(["Falha em uma ação:", reasonOf(error), ...(path ?? [])].join("\n"));
}

/**
 * Toda ação passa por aqui: confere a sessão, valida o que chegou e devolve o
 * erro em português. Ação do servidor é um endereço público como outro qualquer,
 * então nada do que vem do navegador é confiável.
 */
export function action<S extends z.ZodType, T>(schema: S, handler: (ctx: Ctx, input: z.output<S>) => Promise<T>) {
  return async (input: z.input<S>): Promise<Result<T>> => {
    const ctx = await getCtx();
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ok: false, error: issue.message, field: issue.path.join(".") || undefined };
    }
    try {
      const data = await handler(ctx, parsed.data);
      revalidatePath("/", "layout");
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof UserError) return { ok: false, error: error.message, field: error.field };
      report(error);
      return { ok: false, error: "Não deu para salvar agora. Tente de novo em instantes." };
    }
  };
}
