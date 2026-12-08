import { sql } from "drizzle-orm";
import { getDb } from "@/db";


/** Technische controle: draait de app en bereikt ze de databank? Geeft geen gegevens prijs. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ app: "ok", databank: "ok" });
  } catch {
    return Response.json({ app: "ok", databank: "niet bereikbaar" }, { status: 503 });
  }
}
