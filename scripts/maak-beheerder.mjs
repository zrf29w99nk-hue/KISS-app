// Maakt (of markeert) een KIS-beheerder-account.
// Gebruik: npm run kis:beheerder -- <e-mail> "<naam>"
// Een nieuw account krijgt een tijdelijk wachtwoord dat één keer getoond wordt.
import postgres from "postgres";
import { randomUUID, getRandomValues } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { databankUrl } from "./omgeving.mjs";

const [emailRuw, naam] = process.argv.slice(2);
if (!emailRuw) { console.error('Gebruik: npm run kis:beheerder -- <e-mail> "<naam>"'); process.exit(1); }
const email = emailRuw.trim().toLowerCase();
const sql = postgres(databankUrl(), { max: 1, onnotice: () => {} });

const [bestaand] = await sql`select id from auth_user where email = ${email}`;
if (bestaand) {
  await sql`update auth_user set kis_beheerder = true, updated_at = now() where id = ${bestaand.id}`;
  console.log(`Bestaand account ${email} is nu KIS-beheerder.`);
} else {
  if (!naam) { console.error("Geef ook een naam op voor een nieuw account."); process.exit(1); }
  const tekens = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const ruw = Array.from(getRandomValues(new Uint8Array(16)), (b) => tekens[b % tekens.length]).join("");
  const wachtwoord = `${ruw.slice(0, 4)}-${ruw.slice(4, 8)}-${ruw.slice(8, 12)}-${ruw.slice(12)}`;
  const id = randomUUID();
  await sql.begin(async (tx) => {
    await tx`insert into auth_user (id, name, email, kis_beheerder, wachtwoord_wijzigen) values (${id}, ${naam}, ${email}, true, true)`;
    await tx`insert into auth_account (id, account_id, provider_id, user_id, password)
             values (${randomUUID()}, ${id}, 'credential', ${id}, ${await hashPassword(wachtwoord)})`;
  });
  console.log(`KIS-beheerder ${email} aangemaakt.`);
  console.log(`Tijdelijk wachtwoord (wordt niet opnieuw getoond): ${wachtwoord}`);
}
await sql.end();
