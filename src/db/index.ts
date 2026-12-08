import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Databankverbinding. De verbindingsgegevens komen uitsluitend uit de
 * omgevingsvariabele DATABASE_URL (of POSTGRESQL_ADDON_URI op Clever Cloud)
 * en staan nooit in de code.
 *
 * Gebruik getDb() alleen voor accounts en technische zaken. Bedrijfsgegevens
 * lees en schrijf je uitsluitend via metBedrijf(), metGebruiker() of
 * metPlatform(): die zetten de context voor de rijbeveiliging.
 */
let client: ReturnType<typeof postgres> | undefined;
let db: ReturnType<typeof maakDb> | undefined;

function maakDb(c: ReturnType<typeof postgres>) {
  return drizzle(c, { schema });
}

export function databankUrl(): string {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRESQL_ADDON_URI;
  if (!url) throw new Error("Geen databank ingesteld (DATABASE_URL of POSTGRESQL_ADDON_URI).");
  return url;
}

export function getDb() {
  client ??= postgres(databankUrl(), { max: 5 });
  db ??= maakDb(client);
  return db;
}

export async function sluitDb() {
  await client?.end();
  client = undefined;
  db = undefined;
}

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

interface Context {
  gebruikerId: string;
  bedrijfId?: string;
  platform?: boolean;
}

async function metContext<T>(ctx: Context, werk: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('kis.gebruiker_id', ${ctx.gebruikerId}, true),
      set_config('kis.bedrijf_id', ${ctx.bedrijfId ?? ""}, true),
      set_config('kis.platform', ${ctx.platform ? "aan" : ""}, true)`);
    await tx.execute(sql`set local role kis_app`);
    return werk(tx);
  });
}

/** Werk binnen één bedrijf. De databank toont enkel rijen van dat bedrijf. */
export function metBedrijf<T>(gebruikerId: string, bedrijfId: string, werk: (tx: Tx) => Promise<T>) {
  return metContext({ gebruikerId, bedrijfId }, werk);
}

/** Werk zonder actief bedrijf: enkel de eigen toegangen en die bedrijven zijn zichtbaar. */
export function metGebruiker<T>(gebruikerId: string, werk: (tx: Tx) => Promise<T>) {
  return metContext({ gebruikerId }, werk);
}

/**
 * KIS-beheer (bedrijven aanmaken, abonnement). Enkel aanroepen nadat
 * gecontroleerd is dat de gebruiker KIS-beheerder is (zie kern/toegang.ts).
 */
export function metPlatform<T>(gebruikerId: string, werk: (tx: Tx) => Promise<T>) {
  return metContext({ gebruikerId, platform: true }, werk);
}

/**
 * Technisch werk buiten de rijbeveiliging (accounts), maar mét vermelding van
 * wie het uitvoert, zodat het activiteitenlog de juiste persoon noteert.
 */
export function metUitvoerder<T>(gebruikerId: string, werk: (tx: Tx) => Promise<T>) {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('kis.gebruiker_id', ${gebruikerId}, true)`);
    return werk(tx);
  });
}

/**
 * Werk dat KIS zelf uitvoert binnen één bedrijf (bv. automatische archivering),
 * met rijbeveiliging maar zonder uitvoerder: het activiteitenlog en de
 * historiek tonen dan "KIS (automatisch)" in plaats van de toevallige bezoeker.
 */
export function alsSysteemInBedrijf<T>(bedrijfId: string, werk: (tx: Tx) => Promise<T>) {
  return metContext({ gebruikerId: "", bedrijfId }, werk);
}
