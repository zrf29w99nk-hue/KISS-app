// Laadt .env.local (indien aanwezig) voor scripts buiten Next.js.
import { existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
export function databankUrl() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRESQL_ADDON_URI;
  if (!url) { console.error("Geen DATABASE_URL ingesteld (zie .env.example)."); process.exit(1); }
  return url;
}
