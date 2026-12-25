/** Atualiza as tabelas do PostgreSQL. Fora da Vercel isso já acontece ao iniciar o sistema. */
import { run } from "./ambiente";

run(async () => {
  const [{ env }, { migratePostgres }] = await Promise.all([import("../src/server/env"), import("../src/server/db/client")]);
  const url = env().DATABASE_URL_UNPOOLED ?? env().DATABASE_URL;
  if (!url) return console.log("Sem DATABASE_URL, o Garoupa usa o banco embutido, que se atualiza sozinho. Nada a fazer.");
  await migratePostgres(url);
  console.log("Banco de dados atualizado.");
});
