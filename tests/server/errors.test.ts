import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { category } from "@/server/db/schema";
import { newPerson } from "./helpers";

/** Limite negativo: a tabela recusa, e o erro é o que o servidor escreveria no registro. */
const refused = { name: "Consulta da terapeuta", kind: "expense", color: "onca", icon: "heart", budget: -98_765 } as const;

describe("erro de uma consulta", () => {
  it("leva o comando e o motivo, nunca os valores que a pessoa anotou", async () => {
    const { ctx: { db, userId } } = await newPerson();
    const error = await db.insert(category).values({ ...refused, userId }).then(() => null, (e: unknown) => e);
    const written = inspect(error, { depth: Infinity, showHidden: true });
    expect(written).toContain('insert into "category"');
    expect(written).toContain("category_budget_positive");
    for (const value of ["terapeuta", "98765", userId]) expect(written).not.toContain(value);
  });

  it("vale também dentro de uma transação", async () => {
    const { ctx: { db, userId } } = await newPerson();
    const error = await db.transaction((tx) => tx.insert(category).values({ ...refused, userId })).then(() => null, (e: unknown) => e);
    const written = inspect(error, { depth: Infinity, showHidden: true });
    expect(written).toContain("category_budget_positive");
    for (const value of ["terapeuta", "98765", userId]) expect(written).not.toContain(value);
  });
});
