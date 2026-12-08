// Voert de genummerde databankmigraties uit de map drizzle/ uit.
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { databankUrl } from "./omgeving.mjs";

const client = postgres(databankUrl(), { max: 1, onnotice: () => {} });
await migrate(drizzle(client), { migrationsFolder: "drizzle" });
await client.end();
console.log("Databank bijgewerkt.");
