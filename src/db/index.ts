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
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is niet ingesteld.");
  client ??= postgres(url, { max: 5 });
  return drizzle(client);
}
