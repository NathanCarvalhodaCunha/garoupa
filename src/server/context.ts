import type { IsoDate } from "../domain/dates";
import type { Db } from "./db/client";

/** Quem está pedindo e quando. Todo serviço recebe um, e todo SQL filtra por `userId`. */
export interface Ctx {
  db: Db;
  userId: string;
  today: IsoDate;
}

/** Erro com mensagem escrita para a pessoa ler. Os demais viram um aviso genérico. */
export class UserError extends Error {
  constructor(message: string, readonly field?: string) {
    super(message);
  }
}
