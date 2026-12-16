/**
 * Centrale checklijst van de interne audit (KIS-beheer). BESLIST Rob
 * (16/12/2026): één checklijst voor alle klanten, met versies, beheerd door
 * de KIS-beheerder. Een gepubliceerde versie wijzigt niet meer; een nieuwe
 * versie geldt automatisch voor de concepten en de volgende audits.
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { metPlatform } from "@/db";
import { checklijstEis, checklijstVersie } from "@/db/schema";
import { KisFout, vereisKisBeheerder } from "./toegang";
import { vertaalDatabankfout } from "./bestanden";
import { controleerEis, isBeschikbareSoort, type EisInvoer } from "./audit-regels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (t.includes("checklijst_een_concept")) throw new KisFout("Er is al een conceptversie. Werk daarin verder of verwijder ze.");
  if (t.includes("checklijst_eis_code")) throw new KisFout("Deze code bestaat al in deze versie.");
  const m = /KIS_CHECKLIJST_[A-Z]+: ([^\n]+)/.exec(t);
  if (m) throw new KisFout(m[1].trim().replace(/^./, (c) => c.toUpperCase()));
  return vertaalDatabankfout(e);
}

export async function lijstChecklijstVersies(gebruikerId: string, soort = "compliance") {
  await vereisKisBeheerder(gebruikerId);
  return metPlatform(gebruikerId, (tx) =>
    tx.select({
      id: checklijstVersie.id, versie: checklijstVersie.versie, titel: checklijstVersie.titel, status: checklijstVersie.status,
      gepubliceerdOp: checklijstVersie.gepubliceerdOp,
      eisen: sql<number>`(select count(*)::int from checklijst_eis e where e.versie_id = "checklijst_versie"."id")`,
    }).from(checklijstVersie).where(eq(checklijstVersie.soort, soort)).orderBy(desc(checklijstVersie.versie)));
}

export async function haalChecklijstVersie(gebruikerId: string, id: string) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(id)) return null;
  return metPlatform(gebruikerId, async (tx) => {
    const [v] = await tx.select().from(checklijstVersie).where(eq(checklijstVersie.id, id));
    if (!v) return null;
    const eisen = await tx.select().from(checklijstEis).where(eq(checklijstEis.versieId, v.id)).orderBy(asc(checklijstEis.volgorde), asc(checklijstEis.code));
    return { ...v, eisen };
  });
}

/** Nieuwe conceptversie: kopie van de laatst gepubliceerde versie (dezelfde codes). */
export async function nieuweChecklijstVersie(gebruikerId: string, soort = "compliance") {
  await vereisKisBeheerder(gebruikerId);
  if (!isBeschikbareSoort(soort)) throw new KisFout("Onbekende auditsoort.");
  return metPlatform(gebruikerId, async (tx) => {
    const [laatste] = await tx.select().from(checklijstVersie)
      .where(and(eq(checklijstVersie.soort, soort), eq(checklijstVersie.status, "gepubliceerd"))).orderBy(desc(checklijstVersie.versie)).limit(1);
    const [v] = await tx.insert(checklijstVersie).values({
      soort, versie: 0, titel: laatste?.titel ?? "Compliance audit", toelichting: null,
    }).returning({ id: checklijstVersie.id, versie: checklijstVersie.versie });
    if (laatste) {
      await tx.execute(sql`insert into checklijst_eis (versie_id, code, boek, verwijzing, categorie, eis, actie_titel, actie_toelichting, volgorde)
        select ${v.id}::uuid, code, boek, verwijzing, categorie, eis, actie_titel, actie_toelichting, volgorde from checklijst_eis where versie_id = ${laatste.id}::uuid`);
    }
    return v;
  }).catch(vertaal);
}

export async function wijzigChecklijstVersie(gebruikerId: string, id: string, invoer: { titel?: string; toelichting?: string }) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(id)) throw new KisFout("Onbekende versie.");
  const titel = (invoer.titel ?? "").trim();
  if (!titel || titel.length > 200) throw new KisFout("Geef een titel (maximaal 200 tekens).");
  const toelichting = (invoer.toelichting ?? "").trim() || null;
  if (toelichting && toelichting.length > 5000) throw new KisFout("De toelichting is te lang.");
  await metPlatform(gebruikerId, (tx) => tx.update(checklijstVersie).set({ titel, toelichting }).where(eq(checklijstVersie.id, id))).catch(vertaal);
}

export async function publiceerChecklijstVersie(gebruikerId: string, id: string) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(id)) throw new KisFout("Onbekende versie.");
  await metPlatform(gebruikerId, async (tx) => {
    const r = await tx.update(checklijstVersie).set({ status: "gepubliceerd" })
      .where(and(eq(checklijstVersie.id, id), eq(checklijstVersie.status, "concept"))).returning({ id: checklijstVersie.id });
    if (r.length === 0) throw new KisFout("Enkel een conceptversie kan gepubliceerd worden.");
  }).catch(vertaal);
}

export async function verwijderConceptVersie(gebruikerId: string, id: string) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(id)) throw new KisFout("Onbekende versie.");
  await metPlatform(gebruikerId, async (tx) => {
    await tx.delete(checklijstEis).where(eq(checklijstEis.versieId, id));
    const r = await tx.delete(checklijstVersie).where(eq(checklijstVersie.id, id)).returning({ id: checklijstVersie.id });
    if (r.length === 0) throw new KisFout("Onbekende versie.");
  }).catch(vertaal);
}

function leesCode(c: string | undefined): string {
  const x = (c ?? "").trim();
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(x)) throw new KisFout("Geef een code met letters, cijfers, punt of streepje (bv. C-I-38).");
  return x;
}

export async function voegChecklijstEisToe(gebruikerId: string, versieId: string, invoer: EisInvoer & { code?: string; volgorde?: string }) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(versieId)) throw new KisFout("Onbekende versie.");
  const e = controleerEis(invoer);
  const code = leesCode(invoer.code);
  await metPlatform(gebruikerId, async (tx) => {
    const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${checklijstEis.volgorde}), 0)::int` }).from(checklijstEis).where(eq(checklijstEis.versieId, versieId));
    const volgorde = Number(invoer.volgorde) || max + 1;
    await tx.insert(checklijstEis).values({ versieId, code, ...e, volgorde });
  }).catch(vertaal);
}

export async function wijzigChecklijstEis(gebruikerId: string, eisId: string, invoer: EisInvoer & { volgorde?: string }) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(eisId)) throw new KisFout("Onbekende eis.");
  const e = controleerEis(invoer);
  const volgorde = Number(invoer.volgorde);
  await metPlatform(gebruikerId, async (tx) => {
    const r = await tx.update(checklijstEis).set({ ...e, ...(Number.isInteger(volgorde) && volgorde > 0 ? { volgorde } : {}) })
      .where(eq(checklijstEis.id, eisId)).returning({ id: checklijstEis.id });
    if (r.length === 0) throw new KisFout("Onbekende eis.");
  }).catch(vertaal);
}

export async function verwijderChecklijstEis(gebruikerId: string, eisId: string) {
  await vereisKisBeheerder(gebruikerId);
  if (!UUID.test(eisId)) throw new KisFout("Onbekende eis.");
  await metPlatform(gebruikerId, async (tx) => {
    const r = await tx.delete(checklijstEis).where(eq(checklijstEis.id, eisId)).returning({ id: checklijstEis.id });
    if (r.length === 0) throw new KisFout("Onbekende eis.");
  }).catch(vertaal);
}
