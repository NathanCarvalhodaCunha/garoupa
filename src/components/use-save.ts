"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { Result } from "@/server/actions/run";
import { attempt, OUTDATED, reload } from "./attempt";

/** Envia um formulário para uma ação e distribui o erro: no campo certo ou no pé da janela. */
export function useSave(fields: readonly string[] = []) {
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<{ error: string; field?: string } | null>(null);
  const known = problem?.field && fields.includes(problem.field);
  return {
    pending,
    error: problem && !known ? problem.error : null,
    errorFor: (field: string) => (problem?.field === field ? problem.error : null),
    clear: () => setProblem(null),
    fail: (error: string, field?: string) => setProblem({ error, field }),
    save<T>(task: () => Promise<Result<T>>, done: (data: T) => void) {
      setProblem(null);
      start(async () => {
        const result = await attempt(task);
        if (result.ok) done(result.data);
        else setProblem({ error: result.error, field: result.field?.replace(/^(input|entry)\./, "") });
      });
    },
  };
}

/** Para ações de um toque só: o erro aparece num aviso. */
export function useRun() {
  const [pending, start] = useTransition();
  return {
    pending,
    run<T>(task: () => Promise<Result<T>>, done?: (data: T) => void) {
      start(async () => {
        const result = await attempt(task);
        if (result.ok) done?.(result.data);
        else toast.error(result.error, result.error === OUTDATED ? { duration: 12_000, action: { label: "Recarregar", onClick: reload } } : undefined);
      });
    },
  };
}
