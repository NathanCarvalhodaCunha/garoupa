"use client";

import { Button } from "../ui/controls";

export interface FailureProps {
  error: unknown;
  retry: () => void;
}

/** Tela que falhou ao abrir. O motivo fica só no registro do servidor; aqui vai o código para achá-lo lá. */
export function Failure({ error, retry }: FailureProps) {
  const code = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <div className="flex max-w-xl flex-col items-start gap-3 py-10">
      <h1 className="text-2xl">Não deu para abrir esta tela</h1>
      <p className="text-ink-2">
        O servidor teve um problema ao montar a página.{" "}
        {code ? <>Se tentar de novo não resolver, a causa está no registro do servidor, com o código <strong className="text-ink">{code}</strong>.</> : "Tente de novo em instantes."}
      </p>
      <Button className="mt-2" onClick={retry}>Tentar de novo</Button>
    </div>
  );
}
