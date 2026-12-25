/** Cria uma conta de demonstração, com cinco meses de dados fictícios, no banco embutido. */
import { run } from "./ambiente";

const EXAMPLE = { name: "Marina Exemplo", email: "marina@exemplo.com", password: "peixe fora da agua 88" };

run(async () => {
  const [{ env }, { getAuth }, { getDb }, { user }, { loadSample }, { getPreferences }, { todayIn }, { eq }] = await Promise.all([
    import("../src/server/env"), import("../src/server/auth"), import("../src/server/db/client"), import("../src/server/db/schema"),
    import("../src/server/services/sample"), import("../src/server/services/preferences"), import("../src/domain/dates"), import("drizzle-orm"),
  ]);
  if (env().DATABASE_URL) throw new Error("A senha desta conta está publicada no código. Por isso ela só é criada no banco embutido, sem DATABASE_URL.");
  const db = await getDb();
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, EXAMPLE.email));
  if (existing) return console.log(`A conta ${EXAMPLE.email} já existe. Entre com ela ou exclua em Ajustes para criar de novo.`);
  const created = await (await getAuth()).api.signUpEmail({ body: EXAMPLE });
  const ctx = { db, userId: created.user.id, today: todayIn(env().APP_TIMEZONE) };
  await getPreferences(ctx);
  await loadSample(ctx);
  console.log(`Conta de exemplo pronta.\n\n  E-mail: ${EXAMPLE.email}\n  Senha:  ${EXAMPLE.password}\n\nAgora rode "npm run dev" e entre.`);
});
