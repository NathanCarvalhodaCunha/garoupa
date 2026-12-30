import { describe, expect, it } from "vitest";
import { strictSsl } from "@/server/db/client";

const url = (query: string) => `postgres://garoupa@banco.exemplo.com/garoupa${query}`;

describe("endereço do banco", () => {
  it("pede a conferência do certificado pelo nome certo, sem mudar o resto", () => {
    expect(strictSsl(url("?sslmode=require&channel_binding=require"))).toBe(url("?sslmode=verify-full&channel_binding=require"));
    expect(strictSsl(url("?application_name=x&sslmode=prefer"))).toBe(url("?application_name=x&sslmode=verify-full"));
  });

  it.each(["", "?sslmode=disable", "?sslmode=no-verify", "?sslmode=verify-full", "?uselibpqcompat=true&sslmode=require"])("respeita o que já é claro: %s", (query) => {
    expect(strictSsl(url(query))).toBe(url(query));
  });
});
