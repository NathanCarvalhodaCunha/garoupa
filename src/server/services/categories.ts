import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Cents } from "../../domain/money";
import type { EntryKind, Note } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { category, recurring, transaction } from "../db/schema";
import { withRoom } from "./limits";

export interface CategoryView {
  id: string;
  name: string;
  kind: EntryKind;
  icon: string;
  color: Note;
  slug: string | null;
  budget: Cents | null;
  archived: boolean;
}

export async function listCategories({ db, userId }: Ctx, options: { archived?: boolean } = {}): Promise<CategoryView[]> {
  const rows = await db
    .select()
    .from(category)
    .where(and(eq(category.userId, userId), options.archived ? undefined : isNull(category.archivedAt)))
    // "Outros" fica sempre por último, que é onde as pessoas procuram.
    .orderBy(asc(category.kind), sql`coalesce(${category.slug} in ('outros', 'outras-receitas'), false)`, asc(sql`lower(${category.name})`));
  return rows.map((row) => ({
    id: row.id, name: row.name, kind: row.kind, icon: row.icon, color: row.color, slug: row.slug, budget: row.budget,
    archived: row.archivedAt !== null,
  }));
}

export interface CategoryInput {
  name: string;
  kind: EntryKind;
  icon: string;
  color: Note;
  budget: Cents | null;
}

export async function saveCategory(ctx: Ctx, id: string | null, input: CategoryInput): Promise<string> {
  const { db, userId } = ctx;
  const [same] = await db
    .select({ id: category.id, archivedAt: category.archivedAt })
    .from(category)
    .where(
      and(
        eq(category.userId, userId),
        eq(category.kind, input.kind),
        sql`lower(${category.name}) = lower(${input.name})`,
        id ? ne(category.id, id) : undefined,
      ),
    );
  if (same) {
    throw new UserError(
      same.archivedAt ? "Você já teve uma categoria com esse nome. Ela está nas arquivadas." : "Já existe uma categoria com esse nome.",
      "name",
    );
  }
  const values = { name: input.name, icon: input.icon, color: input.color, budget: input.kind === "expense" ? input.budget : null };
  if (id) {
    const updated = await db
      .update(category)
      .set(values)
      .where(and(eq(category.userId, userId), eq(category.id, id)))
      .returning({ id: category.id });
    if (!updated.length) throw new UserError("Essa categoria não existe mais.");
    return id;
  }
  const [row] = await withRoom(ctx, "category", 1, (tx) => tx.insert(category).values({ ...values, kind: input.kind, userId }).onConflictDoNothing().returning({ id: category.id }));
  if (!row) throw new UserError("Já existe uma categoria com esse nome.", "name");
  return row.id;
}

export async function setBudget({ db, userId }: Ctx, id: string, budget: Cents | null): Promise<void> {
  await db
    .update(category)
    .set({ budget })
    .where(and(eq(category.userId, userId), eq(category.id, id), eq(category.kind, "expense")));
}

/** Remove a categoria levando as transações para outra, para nada ficar solto. */
export async function removeCategory(ctx: Ctx, id: string, moveTo: string | null): Promise<void> {
  const { db, userId } = ctx;
  const own = await db.select().from(category).where(eq(category.userId, userId));
  const current = own.find((c) => c.id === id);
  if (!current) throw new UserError("Essa categoria não existe mais.");
  if (moveTo !== null && !own.some((c) => c.id === moveTo && c.id !== id && c.kind === current.kind)) {
    throw new UserError("Escolha para onde vão as transações.", "moveTo");
  }
  await db.transaction(async (tx) => {
    await tx.update(transaction).set({ categoryId: moveTo }).where(and(eq(transaction.userId, userId), eq(transaction.categoryId, id)));
    await tx.update(recurring).set({ categoryId: moveTo }).where(and(eq(recurring.userId, userId), eq(recurring.categoryId, id)));
    await tx.delete(category).where(and(eq(category.userId, userId), eq(category.id, id)));
  });
}
