import { DrizzleQueryError } from "drizzle-orm";
import { PgPreparedQuery } from "drizzle-orm/pg-core";

/** O erro do próprio banco, sem o invólucro do Drizzle. */
export const causeOf = (error: unknown): unknown => (error instanceof Error && error.cause ? error.cause : error);

/** O motivo em uma linha. Quando a conexão falha, a mensagem às vezes vem vazia e só o código explica. */
export function reasonOf(error: unknown): string {
  const cause = causeOf(error);
  if (!(cause instanceof Error)) return `erro do tipo ${typeof cause}`;
  return `${cause.name}: ${cause.message || (cause as NodeJS.ErrnoException).code}`;
}

/**
 * O erro de uma consulta termina no registro do servidor, e os valores enviados iriam junto: o Drizzle
 * os escreve na mensagem e o banco repete a linha recusada. São e-mails, descrições, códigos de sessão.
 * Toda consulta passa por este método do Drizzle. Trocado, o erro leva só o comando e o motivo.
 */
export function hideValuesInErrors(): void {
  const queryWithCache = async (query: string, _values: unknown[], send: () => Promise<unknown>) => {
    try {
      return await send();
    } catch (cause) {
      if (cause instanceof Error) for (const field of ["detail", "where", "params"]) Reflect.deleteProperty(cause, field);
      throw new DrizzleQueryError(query, [], cause as Error);
    }
  };
  Object.assign(PgPreparedQuery.prototype, { queryWithCache });
}
