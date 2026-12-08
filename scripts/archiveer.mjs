// Automatische archivering van het logboek voor alle bedrijven: items zonder
// activiteit gedurende de ingestelde termijn (standaard 365 dagen).
// Bedoeld om later dagelijks te laten lopen op de server (bv. een taak op
// Clever Cloud). De app doet hetzelfde per bedrijf bij het openen van het logboek.
import postgres from "postgres";
import { databankUrl } from "./omgeving.mjs";

const sql = postgres(databankUrl(), { max: 1, onnotice: () => {} });
const [r] = await sql.begin(async (tx) => {
  // Zonder uitvoerder: het activiteitenlog en de historiek tonen "KIS (automatisch)".
  await tx`select set_config('kis.gebruiker_id', '', true)`;
  return tx`select kis_logboek_archiveer(null) as n`;
});
await sql.end();
console.log(`Automatisch gearchiveerd: ${r.n} logboekitem(s).`);
