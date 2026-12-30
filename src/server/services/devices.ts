import { and, eq, gt } from "drizzle-orm";
import type { Ctx } from "../context";
import { session } from "../db/schema";

/**
 * Onde a conta está aberta. Lê direto do banco porque a lista da biblioteca de login só responde nas
 * primeiras 24 horas depois de entrar. O token fica de fora: quem tem ele entra na conta.
 */
export const listDevices = ({ db, userId }: Pick<Ctx, "db" | "userId">) =>
  db
    .select({ id: session.id, userAgent: session.userAgent, seen: session.updatedAt })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())));
