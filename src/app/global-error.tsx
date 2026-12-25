"use client";

import type { FailureProps } from "@/components/shell/failure";

/** Último recurso, para quando nem o layout abriu. Sem folha de estilo: ela pode ser justamente o que falhou. */
export default function GlobalError({ retry }: FailureProps) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeContent: "center", gap: 16, padding: 24, background: "#dbe8ed", color: "#0c2230", fontFamily: "system-ui, sans-serif" }}>
        <title>Garoupa fora do ar</title>
        <h1 style={{ margin: 0, fontSize: 28 }}>O Garoupa não conseguiu abrir</h1>
        <p style={{ margin: 0, maxWidth: "46ch", lineHeight: 1.5 }}>Tente de novo em instantes. Se você cuida do servidor, o motivo está no registro dele.</p>
        <button type="button" onClick={retry} style={{ justifySelf: "start", minHeight: 44, padding: "0 16px", border: 0, borderRadius: 8, background: "#0f6a8b", color: "#fff", font: "inherit", fontWeight: 600, cursor: "pointer" }}>Tentar de novo</button>
      </body>
    </html>
  );
}
