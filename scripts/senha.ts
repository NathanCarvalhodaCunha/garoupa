/** Gera um link para criar uma nova senha, para quando não há e-mail configurado. */
import { run } from "./ambiente";

run(async () => {
  const email = process.argv[2]?.trim().toLowerCase();
  const [{ getAuth }, { env, publicUrl }, { createResetToken }] = await Promise.all([import("../src/server/auth"), import("../src/server/env"), import("../src/server/reset")]);
  if (!email) throw new Error(`Diga de quem é a conta. Por exemplo: ${env().COMANDO_SENHA}`);
  const token = await createResetToken(await getAuth(), email);
  if (!token) throw new Error(`Não há conta com o e-mail ${email}.`);
  console.log(`Abra este link em até 1 hora para criar a nova senha:\n\n  ${publicUrl() ?? "http://localhost:3000"}/redefinir-senha?token=${token}\n\nEle vale uma vez só. Não mande para mais ninguém.`);
});
