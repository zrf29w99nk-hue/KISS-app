import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import * as schema from "@/db/schema";

/**
 * Inloggen via Better Auth (bewezen open-sourcebibliotheek). KIS bouwt geen
 * eigen wachtwoordbeveiliging: hashing, sessies en cookies komen uit de bibliotheek.
 *
 * - Zelf registreren is uitgeschakeld: accounts worden aangemaakt door een
 *   bevoegde beheerder (bedrijfsadmin, consultant of KIS-beheerder).
 * - Toegang tot bedrijven staat los hiervan in de tabel toegang.
 */
export const MIN_WACHTWOORD = 12;

function maakAuth() {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_WACHTWOORD,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 12, // 12 uur
      updateAge: 60 * 60, // verlengen bij activiteit, ten hoogste elk uur
    },
    user: {
      additionalFields: {
        kisBeheerder: { type: "boolean", input: false, defaultValue: false },
        wachtwoordWijzigen: { type: "boolean", input: false, defaultValue: false },
        geblokkeerd: { type: "boolean", input: false, defaultValue: false },
      },
    },
    advanced: { database: { generateId: () => crypto.randomUUID() } },
    plugins: [nextCookies()],
  });
}

let auth: ReturnType<typeof maakAuth> | undefined;
export function getAuth() {
  auth ??= maakAuth();
  return auth;
}
