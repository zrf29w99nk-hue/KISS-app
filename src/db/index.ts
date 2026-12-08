import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * Databankverbinding. De verbindingsgegevens komen uitsluitend uit de
 * omgevingsvariabele DATABASE_URL en staan nooit in de code.
 *
 * Vanaf stap 1 verloopt elke opvraging naar bedrijfsgegevens via een
 * afgeschermde laag die het actieve bedrijf verplicht meekrijgt.
 */
let client: ReturnType<typeof postgres> | undefined;

export function getDb() {
  // Clever Cloud levert POSTGRESQL_ADDON_URI; elders gebruiken we DATABASE_URL.
  const url = process.env.DATABASE_URL ?? process.env.POSTGRESQL_ADDON_URI;
  if (!url) throw new Error("Geen databank ingesteld (DATABASE_URL of POSTGRESQL_ADDON_URI).");
  client ??= postgres(url, { max: 5 });
  return drizzle(client);
}
