"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      containerAriaLabel="Avisos"
      style={{ fontFamily: "inherit" }}
      offset={{ bottom: "1.5rem" }}
      mobileOffset={{ bottom: "calc(5.25rem + env(safe-area-inset-bottom))" }}
      toastOptions={{
        style: {
          background: "var(--ink)", color: "var(--page)", border: "none", borderRadius: "8px", fontFamily: "inherit", fontSize: "0.95rem",
          // Uma janela aberta desliga o clique no resto da página. O aviso fica por cima dela e continua respondendo.
          pointerEvents: "auto",
        },
        actionButtonStyle: { background: "transparent", color: "inherit", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: "3px", fontSize: "0.95rem" },
      }}
    />
  );
}
