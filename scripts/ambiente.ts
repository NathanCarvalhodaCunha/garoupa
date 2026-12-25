import { existsSync } from "node:fs";

// Os mesmos arquivos que o Next lê, na mesma ordem: o primeiro que definir um valor ganha.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

/** Roda a tarefa, fecha o banco e termina com uma mensagem legível se algo der errado. */
export async function run(task: () => Promise<void>): Promise<void> {
  const { closeDb } = await import("../src/server/db/client");
  try {
    await task();
    await closeDb();
    process.exit(0);
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  }
}
