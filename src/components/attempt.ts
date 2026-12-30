"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import type { Result } from "@/server/actions/run";

export const OFFLINE = "Sem conexão com o servidor. Confira sua internet e tente de novo.";
export const OUTDATED = "Saiu uma versão nova do Garoupa e nada foi salvo.";

export const reload = () => window.location.reload();

/** Chama uma ação do servidor. Se ela nem chegou a rodar, devolve o motivo em vez de quebrar a tela. */
export async function attempt<T>(task: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await task();
  } catch (error) {
    // Sessão vencida não é falha: o Next já está levando a pessoa para a tela de entrar.
    unstable_rethrow(error);
    // Cada publicação muda o endereço das ações. Uma página que já estava aberta procura um que não existe mais.
    return { ok: false, error: unstable_isUnrecognizedActionError(error) ? OUTDATED : OFFLINE };
  }
}
