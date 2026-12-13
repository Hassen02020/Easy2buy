/**
 * Définit (ou réinitialise) le mot de passe d'un membre du staff.
 * Usage (en local, avec DATABASE_URL dans .env.local) :
 *   npx tsx scripts/set-staff-password.ts <email> <mot-de-passe>
 * Le mot de passe est passé en argument local : ne pas l'enregistrer dans un historique partagé.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.error("Usage : npx tsx scripts/set-staff-password.ts <email> <mot-de-passe>");
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("Mot de passe trop court (12 caractères minimum).");
    process.exit(1);
  }
  const { db } = await import("../src/db");
  const { staff } = await import("../src/db/schema");
  const { hashPassword } = await import("../src/lib/password");
  const { eq } = await import("drizzle-orm");

  const updated = await db
    .update(staff)
    .set({ passwordHash: hashPassword(password) })
    .where(eq(staff.email, email.trim().toLowerCase()))
    .returning({ id: staff.id });

  if (updated.length === 0) {
    console.error("Aucun membre du staff avec cet email.");
    process.exit(1);
  }
  console.log(`Mot de passe défini pour le staff #${updated[0].id}.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
