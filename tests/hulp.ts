/**
 * Hulp voor databanktests. Gebruikt UITSLUITEND TEST_DATABASE_URL, zodat de
 * tests nooit een werkdatabank leegmaken. Zonder die variabele worden de
 * databanktests overgeslagen (lokaal); in GitHub Actions is ze altijd gezet.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

export const TEST_URL = process.env.TEST_DATABASE_URL;
export const metDatabank = !!TEST_URL;

export async function bereidDatabankVoor() {
  if (!TEST_URL) throw new Error("TEST_DATABASE_URL ontbreekt");
  process.env.DATABASE_URL = TEST_URL;
  const c = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(c), { migrationsFolder: "drizzle" });
  await c`truncate audit_gebeurtenis, audit_afsluiting, audit_vraag, audit, audit_eigen_eis, plan_vaststelling, planopname, plan, actie_bron, actie_gebeurtenis, actie, actie_domein, externe_contact, externe_organisatie, document_versie, document, document_soort, roltoewijzing, persoon, organisatie_eenheid, bedrijf_nace, logboek_categorie, activiteit_log, logboek_gebeurtenis, koppeling, logboek_instelling, logboekitem, nummer_teller, bestand_gebruik, bestand, bedrijf_module, toegang_module, toegang, bedrijf, auth_session, auth_account, auth_verification, auth_user cascade`;
  // Centrale checklijst: enkel de eerste versie (uit de migratie) blijft.
  await c.begin(async (t) => {
    await t`set local session_replication_role = replica`;
    await t`delete from checklijst_eis where versie_id <> '00000000-0000-4000-8000-000000000001'`;
    await t`delete from checklijst_versie where id <> '00000000-0000-4000-8000-000000000001'`;
  });
  return c;
}

export async function maakTestAccount(c: postgres.Sql, naam: string, opties: { kisBeheerder?: boolean } = {}) {
  const id = crypto.randomUUID();
  await c`insert into auth_user (id, name, email, kis_beheerder) values (${id}, ${naam}, ${naam.toLowerCase() + "@test.kis"}, ${!!opties.kisBeheerder})`;
  return { id, naam, email: naam.toLowerCase() + "@test.kis", kisBeheerder: !!opties.kisBeheerder };
}
